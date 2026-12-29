import { execFileSync } from 'node:child_process';

const REPO = 'aadhar41/koshak-credential-manager';
const PROJECT_OWNER = 'aadhar41';
const PROJECT_NUMBER = 34;

const ITEMS = [
  // 9 requested points
  {
    title: 'Attachment Download from Credentials Details Screen',
    milestone: 'M2',
    status: 'Done',
    priority: 'P1',
    area: 'Features',
    estimate: 2,
    labels: ['type:feature', 'area:features', 'priority:P1'],
    body: 'Allow downloading/saving attachments directly from the Credential Details screen on web and Android.',
  },
  {
    title: 'Password Generator for Add/Edit Credentials Page',
    milestone: 'M2',
    status: 'Done',
    priority: 'P1',
    area: 'Features',
    estimate: 3,
    labels: ['type:feature', 'area:features', 'area:security', 'priority:P1'],
    body: 'Embed the cryptographically secure password generator and strength meter inside Add/Edit Credential forms.',
  },
  {
    title: '2FA Screen in Application',
    milestone: 'M5',
    status: 'Done',
    priority: 'P1',
    area: 'Features',
    estimate: 3,
    labels: ['type:feature', 'area:features', 'priority:P1'],
    body: 'Dedicated 2FA/TOTP view displaying live 6-digit codes, countdowns, and invalid-secret diagnostics.',
  },
  {
    title: 'Multiple Select Delete',
    milestone: 'M2',
    status: 'Done',
    priority: 'P2',
    area: 'Features',
    estimate: 3,
    labels: ['type:feature', 'area:features', 'priority:P2'],
    body: 'Support multi-select bulk actions for archiving, moving to Trash, restoring, or permanently deleting credentials.',
  },
  {
    title: 'Empty Onboarding Screen',
    milestone: 'M1',
    status: 'Done',
    priority: 'P1',
    area: 'UI/UX',
    estimate: 2,
    labels: ['type:feature', 'area:ui', 'priority:P1'],
    body: 'First-launch / empty-vault onboarding screen in #0E1726 and #EFE0B9 styling with quick add and import actions.',
  },
  {
    title: 'Option to change master password',
    milestone: 'M3',
    status: 'Done',
    priority: 'P1',
    area: 'Security',
    estimate: 4,
    labels: ['type:feature', 'area:security', 'priority:P1'],
    body: 'In-app flow to verify the current Master Password and rotate/re-wrap vault protection without data loss.',
  },
  {
    title: 'Trash and Archive Page Options',
    milestone: 'M2',
    status: 'Done',
    priority: 'P1',
    area: 'Features',
    estimate: 2,
    labels: ['type:feature', 'area:features', 'priority:P1'],
    body: 'Complete Archive and Trash management controls (unarchive, restore, retention info, and permanent purge).',
  },
  {
    title: 'Pinned Mostly Used / Pinning Favourites',
    milestone: 'M1',
    status: 'Done',
    priority: 'P1',
    area: 'UI/UX',
    estimate: 2,
    labels: ['type:feature', 'area:ui', 'area:features', 'priority:P1'],
    body: 'Pin favorite and frequently accessed credentials at the top of the vault dashboard.',
  },
  {
    title: 'Google Drive Backup Options',
    milestone: 'M4',
    status: 'Todo',
    priority: 'P2',
    area: 'Backup',
    estimate: 5,
    labels: ['type:feature', 'area:backup', 'priority:P2'],
    body: 'Optional encrypted .koshak backup upload/restore integration with Google Drive.',
  },

  // 6 potential new features
  {
    title: 'Android Autofill Service: Native AutofillService integration',
    milestone: 'M4',
    status: 'In Progress',
    priority: 'P1',
    area: 'Android',
    estimate: 8,
    labels: ['type:feature', 'area:android', 'area:security', 'priority:P1'],
    body: 'Native Android AutofillService provider so credentials fill directly into third-party apps and browsers.',
  },
  {
    title: 'Master Password rotation (DEK re-wrapping)',
    milestone: 'M3',
    status: 'In Progress',
    priority: 'P1',
    area: 'Security',
    estimate: 5,
    labels: ['type:feature', 'area:security', 'priority:P1'],
    body: 'Cryptographic DEK re-wrapping flow so rotating the Master Password does not require re-encrypting every record.',
  },
  {
    title: 'Aged-credential and 2FA-gap rules in Security Audit',
    milestone: 'M5',
    status: 'Done',
    priority: 'P2',
    area: 'Security',
    estimate: 3,
    labels: ['type:feature', 'area:security', 'priority:P2'],
    body: 'Surface credentials older than a configurable threshold (e.g. >180 days) and active accounts missing 2FA.',
  },
  {
    title: 'Attachment binary encryption and export',
    milestone: 'M3',
    status: 'In Progress',
    priority: 'P1',
    area: 'Security',
    estimate: 5,
    labels: ['type:feature', 'area:security', 'area:backup', 'priority:P1'],
    body: 'Encrypt and restore actual attachment binaries inside v2 backups plus per-item encrypted export.',
  },
  {
    title: 'Passkey / FIDO2 and QR TOTP scanning',
    milestone: 'M5',
    status: 'Todo',
    priority: 'P1',
    area: 'Security',
    estimate: 5,
    labels: ['type:feature', 'area:security', 'area:features', 'priority:P1'],
    body: 'Camera-based otpauth:// QR code enrollment for 2FA and optional passkey/exportable-key support.',
  },
  {
    title: 'Automated backup reminders and integrity checks',
    milestone: 'M4',
    status: 'Todo',
    priority: 'P2',
    area: 'Backup',
    estimate: 3,
    labels: ['type:feature', 'area:backup', 'priority:P2'],
    body: 'Scheduled local reminders to export a fresh .koshak backup and pre-merge dry-run diffs on import.',
  },
];

function ghJson(args) {
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8' }));
}

function runGh(args) {
  return execFileSync('gh', args, { encoding: 'utf8' }).trim();
}

const project = ghJson([
  'project', 'view', String(PROJECT_NUMBER),
  '--owner', PROJECT_OWNER,
  '--format', 'json',
]);

const fields = ghJson([
  'project', 'field-list', String(PROJECT_NUMBER),
  '--owner', PROJECT_OWNER,
  '--format', 'json',
]).fields;

const fieldByName = new Map(fields.map((f) => [f.name.toLowerCase(), f]));

const existingIssues = ghJson([
  'issue', 'list',
  '--repo', REPO,
  '--state', 'all',
  '--limit', '200',
  '--json', 'title,url',
]);
const existingByTitle = new Map(existingIssues.map((i) => [i.title, i.url]));

const projectItems = ghJson([
  'project', 'item-list', String(PROJECT_NUMBER),
  '--owner', PROJECT_OWNER,
  '--limit', '200',
  '--format', 'json',
]).items || [];
const projectItemByTitle = new Map(
  projectItems.filter((i) => i.title).map((i) => [i.title, i.id])
);

function setFieldValue(itemId, fieldName, value) {
  const field = fieldByName.get(fieldName.toLowerCase());
  if (!field || value === undefined || value === null) return;

  if (field.type === 'SINGLE_SELECT' || Array.isArray(field.options)) {
    const opt = (field.options || []).find(
      (o) => o.name.toLowerCase() === String(value).toLowerCase()
    );
    if (!opt) return;
    runGh([
      'project', 'item-edit',
      '--id', itemId,
      '--project-id', project.id,
      '--field-id', field.id,
      '--single-select-option-id', opt.id,
    ]);
    return;
  }

  if (field.type === 'NUMERIC' && typeof value === 'number') {
    runGh([
      'project', 'item-edit',
      '--id', itemId,
      '--project-id', project.id,
      '--field-id', field.id,
      '--number', String(value),
    ]);
    return;
  }

  if (field.type === 'TEXT') {
    runGh([
      'project', 'item-edit',
      '--id', itemId,
      '--project-id', project.id,
      '--field-id', field.id,
      '--text', String(value),
    ]);
  }
}

for (const item of ITEMS) {
  let issueUrl = existingByTitle.get(item.title);
  if (!issueUrl) {
    issueUrl = runGh([
      'issue', 'create',
      '--repo', REPO,
      '--title', item.title,
      '--body', item.body,
      ...item.labels.flatMap((l) => ['--label', l]),
    ]);
  }

  let itemId = projectItemByTitle.get(item.title);
  if (!itemId) {
    const added = ghJson([
      'project', 'item-add', String(PROJECT_NUMBER),
      '--owner', PROJECT_OWNER,
      '--url', issueUrl,
      '--format', 'json',
    ]);
    itemId = added.id;
  }

  setFieldValue(itemId, 'Status', item.status);
  setFieldValue(itemId, 'Priority', item.priority);
  setFieldValue(itemId, 'Area', item.area);
  setFieldValue(itemId, 'Milestone', item.milestone);
  setFieldValue(itemId, 'Estimate', item.estimate);

  console.log(`Synced: ${item.title} -> ${issueUrl}`);
}
