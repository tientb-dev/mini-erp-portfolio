import {
  Body, CanActivate, Controller, ExecutionContext, Get, HttpCode, HttpStatus, Injectable, Param, ParseIntPipe, Patch, Post, Req,
  SetMetadata, UnauthorizedException, ForbiddenException, PayloadTooLargeException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';
import { Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { BusinessError } from '../workflow/workflow';
import { AccountSecurityService, PASSWORD_MAX_LENGTH } from './account-security';
import { loadDataScope } from './data-scope';
import { loadGrants } from './authorization';
import { AttemptLimiter } from './attempt-limiter';
import { DEMO_LIMITS, demoAccounts, demoAllowed } from './public-demo';

/** Resolved on every request; permissions and warehouse scope come from the DB, not the token. */
export interface CurrentUser {
  id: number;
  username: string;
  fullName: string;
  permissions: string[];
  roleCodes?: string[];
  warehouseIds: number[];
  mustChangePassword?: boolean;
  /** Signed in through Public Demo (PROD4): re-checked against the demo policy on every request. */
  isDemo?: boolean;
  /** Session of the current HTTP request; absent for service-level callers (seed, tests). */
  sessionId?: string;
}

export type AuthedRequest = Request & { user: CurrentUser };

const PERMISSIONS_KEY = 'permissions';
const PUBLIC_KEY = 'public';
const PASSWORD_CHANGE_KEY = 'passwordChangeAllowed';
/** All listed FUNCTION.ACTION permissions are required. */
export const RequirePermissions = (...codes: string[]) => SetMetadata(PERMISSIONS_KEY, codes);
export const Public = () => SetMetadata(PUBLIC_KEY, true);
/** Reachable while `must_change_password` is set (BA-USR-06): only me, change-password and logout. */
const AllowedBeforePasswordChange = () => SetMetadata(PASSWORD_CHANGE_KEY, true);
const DEMO_DENIED_KEY = 'demoDenied';
/** Self-service security changes (password, profile) are closed to shared demo sessions (PROD4). */
export const NotForDemo = () => SetMetadata(DEMO_DENIED_KEY, true);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class IdentityService {
  constructor(private readonly ds: DataSource) {}

  /** Service-level load (no session); HTTP requests go through AuthGuard, which also requires an open session. */
  async loadCurrentUser(id: number, sessionId?: string): Promise<CurrentUser | null> {
    const user = await loadGrants(this.ds.manager, id, sessionId);
    return user ? { ...user, ...(sessionId ? { sessionId } : {}) } : null;
  }
}

/** Global guard: authentication (Bearer JWT + open session) + RBAC FUNCTION.ACTION (ADR-0006, ADR-0018). */
@Injectable()
export class AuthGuard implements CanActivate {
  /** Bytes of demo uploads still in progress, per account (storage quota under concurrency). */
  private readonly uploadsInFlight = new Map<number, number>();

  constructor(
    private readonly reflector: Reflector, private readonly jwt: JwtService, private readonly identity: IdentityService,
    private readonly limiter: AttemptLimiter, private readonly ds: DataSource,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) throw new UnauthorizedException();
    let claims: { sub?: unknown; sid?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    // Legacy tokens without a session id are rejected (OA1.2).
    if (typeof claims.sub !== 'number' || typeof claims.sid !== 'string' || !UUID.test(claims.sid)) throw new UnauthorizedException();
    const user = await this.identity.loadCurrentUser(claims.sub, claims.sid);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    if (user.isDemo) await this.checkDemo(req, ctx.switchToHttp().getResponse<Response>(), targets);

    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PASSWORD_CHANGE_KEY, targets)) {
      throw new BusinessError('PASSWORD_CHANGE_REQUIRED', 'Change your password to continue', HttpStatus.FORBIDDEN);
    }
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ?? [];
    const missing = required.filter((p) => !user.permissions.includes(p));
    if (missing.length) throw new ForbiddenException(`Missing permission: ${missing.join(', ')}`);
    return true;
  }

  /**
   * Fail closed: a demo session ends (401) as soon as the feature is off, the account leaves the configured list, or
   * it gains an administrative grant, even while the session is open (no privilege escalation through a shared login).
   */
  private async checkDemo(req: AuthedRequest, res: Response, targets: Parameters<Reflector['getAllAndOverride']>[1]) {
    if (!demoAllowed(req.user)) throw new UnauthorizedException();
    if (this.reflector.getAllAndOverride<boolean>(DEMO_DENIED_KEY, targets)) {
      throw new BusinessError('DEMO_RESTRICTED', 'Not available in the public demo', HttpStatus.FORBIDDEN);
    }
    if (req.method === 'GET' || req.method === 'HEAD') return;
    if (!this.limiter.take(`demo-write:${req.ip}`, DEMO_LIMITS.writesPerIp())) {
      throw new BusinessError('TOO_MANY_ATTEMPTS', 'Too many requests. Wait a moment and try again', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!req.headers['content-type']?.startsWith('multipart/')) return;
    // Uploads: a per-file cap below the normal one and a storage quota per demo account (VPS protection).
    // A chunked body has no length to check, so it is refused too.
    const bytes = Number(req.headers['content-length']);
    if (!(bytes <= DEMO_LIMITS.maxFileBytes())) throw new PayloadTooLargeException();
    // Reserve before reading usage, so concurrent uploads of one account each count the others still in flight;
    // the reservation lasts until the response closes, when the stored file (if any) is in the sum instead.
    // shortcut: per-process reservations (like AttemptLimiter); a shared store is needed if the API runs as several instances.
    const id = req.user.id;
    const inFlight = this.uploadsInFlight.get(id) ?? 0;
    this.uploadsInFlight.set(id, inFlight + bytes);
    const release = () => {
      const left = (this.uploadsInFlight.get(id) ?? bytes) - bytes;
      if (left > 0) this.uploadsInFlight.set(id, left); else this.uploadsInFlight.delete(id);
    };
    let reserved = false;
    try {
      const [{ used }] = await this.ds.query(`SELECT COALESCE(sum(size_bytes), 0)::bigint AS used
        FROM document_dossier_files WHERE uploaded_by = $1`, [id]);
      if (Number(used) + inFlight + bytes > DEMO_LIMITS.storageBytes()) {
        throw new BusinessError('DEMO_STORAGE_FULL', 'The demo storage quota for this role is used up', HttpStatus.PAYLOAD_TOO_LARGE);
      }
      res.once('close', release);
      reserved = true;
    } finally {
      if (!reserved) release();
    }
  }
}

class LoginDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) username!: string;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(PASSWORD_MAX_LENGTH) password!: string;
}

class DemoLoginDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) username!: string;
}

class ChangePasswordDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(PASSWORD_MAX_LENGTH) currentPassword!: string;
  /** Length policy is checked by the service so every path (self, admin reset) shares one rule. */
  @ApiProperty() @IsString() @MaxLength(PASSWORD_MAX_LENGTH) newPassword!: string;
}

class ResetPasswordDto {
  @ApiProperty() @IsString() @MaxLength(PASSWORD_MAX_LENGTH) temporaryPassword!: string;
  @ApiProperty() @IsInt() @Min(1) version!: number;
}

class AccountStatusDto {
  @ApiProperty() @IsBoolean() isActive!: boolean;
  @ApiProperty() @IsInt() @Min(1) version!: number;
}

class VersionDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly accounts: AccountSecurityService, private readonly ds: DataSource) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.accounts.login(dto.username, dto.password, req.ip);
  }

  /** Public Demo roles for the sign-in screen; empty when the feature is off. Never carries a credential. */
  @Public()
  @Get('demo-accounts')
  demoAccounts() {
    return demoAccounts();
  }

  @Public()
  @Post('demo-login')
  @HttpCode(200)
  demoLogin(@Body() dto: DemoLoginDto, @Req() req: Request) {
    return this.accounts.demoLogin(dto.username, req.ip);
  }

  @ApiBearerAuth()
  @AllowedBeforePasswordChange()
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    return this.ds.transaction('REPEATABLE READ', async m => {
      const me = await loadGrants(m, req.user.id, req.user.sessionId);
      if (!me) throw new UnauthorizedException();
      if (me.mustChangePassword) return me;
      const scope = await loadDataScope(m, me.id, false, true);
      const permissions = me.permissions.filter(code => {
        if (!code.startsWith('PR.') && !code.startsWith('SALES_CONTRACT.')) return true;
        const scopes = scope.grants[code];
        return scopes === null || Boolean(scopes?.length);
      });
      return { ...me, permissions, ownerOrgUnits: scope.orgUnits?.filter(unit => scope.orgUnitIds.includes(unit.id)) ?? [] };
    });
  }

  @ApiBearerAuth()
  @AllowedBeforePasswordChange()
  @Post('logout')
  @HttpCode(204)
  logout(@Req() req: AuthedRequest) {
    return this.accounts.logout(req.user.id, req.user.sessionId!);
  }

  /** Ends every session, including this one; the client signs in again (F-OA0-01). */
  @ApiBearerAuth()
  @AllowedBeforePasswordChange()
  @NotForDemo()
  @Post('change-password')
  @HttpCode(204)
  changePassword(@Req() req: AuthedRequest, @Body() dto: ChangePasswordDto) {
    return this.accounts.changePassword({ id: req.user.id, sessionId: req.user.sessionId }, dto.currentPassword, dto.newPassword);
  }
}

const actor = (req: AuthedRequest) => ({ id: req.user.id, sessionId: req.user.sessionId });

/** OA1.2 account security operations; the full User Management screen and API come with OA2. */
@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/users/:id')
export class AccountAdminController {
  constructor(private readonly accounts: AccountSecurityService) {}

  @Get('account')
  @RequirePermissions('USER.VIEW')
  state(@Param('id', ParseIntPipe) id: number) {
    return this.accounts.accountState(id);
  }

  @Post('reset-password')
  @HttpCode(204)
  @RequirePermissions('USER.MANAGE')
  resetPassword(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto) {
    return this.accounts.resetPassword(actor(req), id, dto.temporaryPassword, dto.version);
  }

  @Patch('account-status')
  @HttpCode(204)
  @RequirePermissions('USER.MANAGE')
  setStatus(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: AccountStatusDto) {
    return this.accounts.setAccountStatus(actor(req), id, dto.isActive, dto.version);
  }

  @Post('unlock')
  @HttpCode(204)
  @RequirePermissions('USER.MANAGE')
  unlock(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: VersionDto) {
    return this.accounts.unlock(actor(req), id, dto.version);
  }
}
