// Writes the scene-07 UI pages: one real still each, with highlight boxes / notes timed to the voice (--d, seconds from
// the segment start). Boxes: hp = permission (blue), hs = data scope (green), hw = workflow / state (slate), hr = neutral focus.
// Coordinates are CSS px on the 1920×1080 frame (stills are 3840×2160). Usage: node build-pages.mjs
import { writeFileSync } from 'node:fs';

const B = (cls, d, [x, y, w, h], o) => `<div class="${cls} flash" style="--d:${d};${o ? `--o:${o};` : ''}left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>`;
const N = (cls, d, [x, y], text, sub) => `<div class="note ${cls} flash" style="--d:${d};left:${x}px;top:${y}px">${sub ? `<div>${text}<small>${sub}</small></div>` : text}</div>`;
const ACCOUNT = [1690, 4, 222, 44];
const PAGES = {
  // B · "Nhân sự kinh doanh đăng nhập vào hệ thống." — who is signed in.
  'b1-sales-signed-in': ['b1-contract-general', B('hp', 0.4, ACCOUNT), N('p', 0.6, [1350, 70], 'Signed in: Nguyen Minh Anh', 'E1001 · Sales')],
  // "…tạo hợp đồng, xác định người phụ trách" — responsible Sales / PM are the data-scope anchors of the contract.
  'b2-contract-general': ['b1-contract-general', B('hr', 2.4, [272, 248, 1616, 136]),
    B('hs', 4.3, [276, 402, 1072, 48]), N('s', 4.5, [430, 470], 'Responsible sales & PM', 'Contract data scope: Responsible')],
  'b3-contract-items': ['b2-contract-items', B('hr', 0.3, [276, 290, 1612, 200]), N('n', 0.5, [276, 520], '3 contract lines')],
  'b4-contract-file': ['b1-contract-general', B('hr', 0.3, [1214, 444, 674, 70]), N('n', 0.5, [1214, 540], 'Signed contract (PDF)')],
  // C · contract activated → New PR from the contract.
  'c1-contract-active': ['b5-contract-active-clean', B('hr', 0.3, [632, 138, 76, 40]), N('n', 0.5, [740, 128], 'Activated contract')],
  'c2-new-pr': ['c0-contract-prs-tab', B('hr', 0.2, [460, 212, 228, 48]), B('hp', 1.0, [1768, 272, 120, 48]),
    N('p', 1.2, [1330, 360], 'New PR from this contract', 'PR.CREATE · Responsible')],
  'c3-line-link': ['c2-pr-sc-line-link', B('hr', 0.6, [184, 494, 140, 154]), B('hr', 0.9, [1528, 494, 266, 154]),
    N('n', 1.1, [760, 392], 'PR line → sales contract line')],
  'c4-pr-contract': ['c1-pr-general-items', B('hr', 0.4, [680, 446, 664, 46]), N('n', 0.6, [700, 384], 'Source: SC-2026-000001')],
  // D · eligible candidates from the workflow candidate groups.
  'd1-approver-candidates': ['d1-approver-candidates', B('hw', 0.6, [822, 422, 516, 116]),
    N('w', 0.8, [822, 640], 'Eligible approvers', 'PR approval – Sales route')],
  'd2-receiver-candidates': ['d2-receiver-candidates', B('hw', 0.4, [1358, 422, 516, 106]),
    N('w', 0.6, [1290, 640], 'Eligible receivers', 'PR receiving')],
  'd3-pending': ['d5-pr-pending', B('hw', 0.5, [694, 140, 176, 42]), N('w', 0.7, [900, 130], 'Pending approval')],
  // E · Sales approver: own menu, assigned PR, contract not visible, approve.
  'e1-approver-home': ['e1-approver-pr-list', B('hp', 0.3, ACCOUNT), B('hp', 1.6, [6, 52, 234, 82]),
    N('p', 1.8, [270, 420], 'Functions: Purchasing only', 'Effective access of Sales approver'), B('hw', 3.4, [262, 312, 1630, 46])],
  'e2-approver-pr': ['e2-approver-pr-general', B('hs', 0.4, [680, 446, 664, 46]), N('s', 0.6, [700, 384], 'Sales contract: not shown', 'No sales contract access')],
  'e3-approve': ['e5-approve-confirm', B('hw', 1.0, [654, 428, 612, 228]), N('w', 1.2, [1300, 470], 'Assigned approver', 'PR.APPROVE · Assigned')],
  'e4-forwarded': ['e6-pr-pending-receipt', B('hw', 0.5, [1350, 358, 532, 260]), N('w', 0.7, [1350, 650], 'Forwarded to the assigned receiver')],
  // F · Purchasing: PR data yes, sales contract no; receive.
  'f1-purchaser-pr': ['f2-purchaser-pr-general', B('hp', 0.2, ACCOUNT), B('hs', 1.3, [680, 446, 664, 46]),
    N('s', 1.5, [700, 384], 'PR data: visible · Sales contract: not shown', 'PR.VIEW · All')],
  'f2-contract-denied': ['g2-purchaser-contract-denied', B('hp', 0.4, [840, 420, 480, 290]), N('p', 0.6, [1360, 520], 'Sales contract: no permission', 'SALES_CONTRACT.VIEW not granted')],
  'f3-receive': ['f3-receive-confirm', B('hw', 0.3, [654, 428, 612, 228]), N('w', 0.5, [1300, 470], 'Assigned receiver', 'PR.RECEIVE · Assigned')],
  'f4-done': ['f4-pr-completed', B('hw', 0.3, [694, 140, 80, 42]), N('w', 0.5, [800, 130], 'Workflow completed')],
  // H · real document history.
  'h1-history': ['h1-pr-history', B('hr', 0.5, [282, 428, 1598, 162]), B('hw', 4.5, [912, 428, 340, 162]),
    N('w', 4.7, [912, 620], 'Submitted · Approved · Received', 'Who did what, and when')],
};
for (const [name, [still, ...marks]] of Object.entries(PAGES))
  writeFileSync(new URL(`${name}.html`, import.meta.url), `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="../../../tools/templates/motion.css"><link rel="stylesheet" href="../03-roles-data-scope/ui.css"><link rel="stylesheet" href="ui.css">
<body><img class="shot" src="../../source/footage/07-business-scenario/${still}.png">
${marks.join('\n')}
</body>\n`);
console.log(Object.keys(PAGES).length, 'pages');
