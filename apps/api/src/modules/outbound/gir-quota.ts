/**
 * GIR quota-holding rule (03 §10.1, CT2) as SQL, with no imports so Procurement can apply it when a DONE PO is canceled
 * (PO-CANCEL-GIR, 03 §6) without a module cycle. Expressions expect GIR line alias `l` and GIR alias `g`.
 */

/** Statuses that hold HĐ-line and PR-line quota (CT2); DRAFT and CANCELED never do. */
export const GIR_HOLDING = `'WAITING_FOR_APPROVE', 'REJECTED', 'APPROVED'`;

/** Quota usage of one GIR line: requested quantity, or only the issued quantity once the GIR is COMPLETED (03 §10.1). */
export const GIR_USED_EXPR = `CASE WHEN g.execution_status = 'COMPLETED' THEN
    (SELECT COALESCE(SUM(gl.quantity), 0) FROM goods_issue_lines gl JOIN goods_issues gi ON gi.id = gl.goods_issue_id
      WHERE gl.goods_issue_request_line_id = l.id AND gi.approval_status = 'APPROVED')
  ELSE l.quantity END`;
