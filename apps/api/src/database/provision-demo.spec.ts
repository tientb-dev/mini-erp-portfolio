import { demoAccounts } from '../modules/identity/public-demo';
import { DEMO_ACCOUNTS, publicDemoAccountsValue } from './provision-demo';

describe('PUBLIC_DEMO_ACCOUNTS value (PROD5.5b)', () => {
  it('parses through the live Public Demo policy into the nine accounts with their descriptions', () => {
    const list = demoAccounts({ PUBLIC_DEMO_ENABLED: 'true', PUBLIC_DEMO_ACCOUNTS: publicDemoAccountsValue() });
    expect(list.map(a => a.username)).toEqual(DEMO_ACCOUNTS.map(a => a.username));
    expect(list).toHaveLength(9);
    expect(list.find(a => a.username === 'demo.purchaser')?.description).toContain('ĐNNK');
    expect(list.every(a => a.label && a.description)).toBe(true);
  });
});
