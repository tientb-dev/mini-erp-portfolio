import { useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Stack, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import type { ReactNode } from 'react';
import FolderOutlined from '@mui/icons-material/FolderOutlined';
import { useTranslation } from 'react-i18next';
import { ActionButton } from '../../shared/components/ActionButton';
import { DocumentEmptyState } from '../../shared/components/DocumentEmptyState';
import { FileAttachmentCell } from '../../shared/components/FileAttachmentCell';
import { FormDialog } from '../../shared/components/FormDialog';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { PrDossierPanel } from './PrDossierPanel';
import type { DossierFile, PrDossierModel } from './pr-dossier';

function DossierSection({ title, children }: { title: string; children: ReactNode }) {
  return <Accordion defaultExpanded disableGutters variant="outlined" sx={{ '&::before': { display: 'none' } }}>
    <AccordionSummary expandIcon={<ExpandMore />} sx={{ minHeight: 40 }}>
      <Typography variant="subtitle2">{title}</Typography>
    </AccordionSummary>
    <AccordionDetails sx={{ pt: 0 }}>{children}</AccordionDetails>
  </Accordion>;
}

/** PR and PO dossier: configured rows plus supplemental files (UAT R04). */
export function DocumentDossierPanel({ model, saving, onSave, onResult, templateConflict, onTemplateResolved }: {
  model: PrDossierModel; saving: boolean; onSave?: () => void; onResult: (result: ActionResult) => void;
  templateConflict?: boolean; onTemplateResolved?: () => void;
}) {
  const { t } = useTranslation();
  const [remove, setRemove] = useState<DossierFile>();
  const [replacement, setReplacement] = useState<{ previous: DossierFile; file: File }>();
  const failure = (key: string, error: unknown) => onResult({ success: false, message: t(key), error });
  const editable = model.canManage && !saving && !model.pending;
  return <Stack spacing={1.5}>
    {onSave && model.canManage && <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
      <ActionButton action="save" variant="outlined"
        onClick={onSave} disabled={!model.dirty || model.pending || model.invalid || saving}>{t('prDossier.save')}</ActionButton>
    </Stack>}
    <DossierSection title={t('po.dossierConfigured')}>
      <PrDossierPanel model={model} saving={saving} onResult={onResult}
        templateConflict={templateConflict} onTemplateResolved={onTemplateResolved} />
    </DossierSection>
    <DossierSection title={t('po.dossierSupplemental')}><Stack spacing={1}>
      {model.supplements.map(file => <FileAttachmentCell key={file.id} name={file.name} editable={editable} pending={false}
          onChoose={chosen => setReplacement({ previous: file, file: chosen })}
          onOpen={() => void model.open(file).catch(error => failure('prDossier.downloadFailed', error))}
          onDownload={() => void model.download(file).catch(error => failure('prDossier.downloadFailed', error))}
          onRemove={() => setRemove(file)} />)}
      {!model.supplements.length && !model.canManage && !model.loading && !model.error &&
          <DocumentEmptyState icon={<FolderOutlined fontSize="small" />} label={t('pr.noDossier')} />}
      {model.canManage && <FileAttachmentCell editable={editable} pending={model.working.has(0)}
          onOpen={() => {}} onDownload={() => {}} onRemove={() => {}}
          onChoose={file => void model.uploadSupplement(file).catch(error => failure('prDossier.uploadFailed', error))} />}
    </Stack></DossierSection>
    {remove && <FormDialog title={t('prDossier.remove')} description={remove.name} submitAction="delete"
      submitLabel={t('prDossier.removeAction')} pending={false} error={null} canSubmit
      onClose={() => setRemove(undefined)} onSubmit={() => { model.removeSupplement(remove); setRemove(undefined); }}>
      {t('prDossier.onSave')}
    </FormDialog>}
    {replacement && <FormDialog title={t('prDossier.replace')} description={replacement.previous.name} submitAction="replace"
      submitLabel={t('prDossier.replaceAction')} pending={false} error={null} canSubmit
      onClose={() => setReplacement(undefined)} onSubmit={() => {
        setReplacement(undefined);
        void model.uploadSupplement(replacement.file).then(() => model.removeSupplement(replacement.previous))
          .catch(error => failure('prDossier.uploadFailed', error));
      }}>
      {replacement.file.name}
    </FormDialog>}
  </Stack>;
}
