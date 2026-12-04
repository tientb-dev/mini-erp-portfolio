import { useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Stack, Typography } from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import { useTranslation } from 'react-i18next';
import { ActionButton } from '../../shared/components/ActionButton';
import { FileAttachmentCell } from '../../shared/components/FileAttachmentCell';
import { FormDialog } from '../../shared/components/FormDialog';
import type { ActionResult } from '../../shared/components/ActionResultDialog';
import { PrDossierPanel } from './PrDossierPanel';
import type { DossierFile, PrDossierModel } from './pr-dossier';

export function PoDossierPanel({ model, saving, onSave, onResult, templateConflict, onTemplateResolved }: {
  model: PrDossierModel; saving: boolean; onSave?: () => void; onResult: (result: ActionResult) => void;
  templateConflict?: boolean; onTemplateResolved?: () => void;
}) {
  const { t } = useTranslation();
  const [remove, setRemove] = useState<DossierFile>();
  const [replacement, setReplacement] = useState<{ previous: DossierFile; file: File }>();
  const failure = (key: string, error: unknown) => onResult({ success: false, message: t(key), error });
  const editable = model.canManage && !saving && !model.pending;
  return <Stack spacing={1}>
    {onSave && model.canManage && <ActionButton action="save" variant="outlined" sx={{ alignSelf: 'flex-end' }}
      onClick={onSave} disabled={!model.dirty || model.pending || model.invalid || saving}>{t('prDossier.save')}</ActionButton>}
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary expandIcon={<ExpandMore />}><Typography>{t('po.dossierConfigured')}</Typography></AccordionSummary>
      <AccordionDetails><PrDossierPanel model={model} saving={saving} onResult={onResult}
        templateConflict={templateConflict} onTemplateResolved={onTemplateResolved} /></AccordionDetails>
    </Accordion>
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary expandIcon={<ExpandMore />}><Typography>{t('po.dossierSupplemental')}</Typography></AccordionSummary>
      <AccordionDetails><Stack spacing={1}>
        {model.supplements.map(file => <FileAttachmentCell key={file.id} name={file.name} editable={editable} pending={false}
          onChoose={chosen => setReplacement({ previous: file, file: chosen })}
          onDownload={() => void model.download(file).catch(error => failure('prDossier.downloadFailed', error))}
          onRemove={() => setRemove(file)} />)}
        {!model.supplements.length && !model.canManage && <Typography variant="body2">{t('pr.noDossier')}</Typography>}
        {model.canManage && <FileAttachmentCell editable={editable} pending={model.working.has(0)}
          onDownload={() => {}} onRemove={() => {}}
          onChoose={file => void model.uploadSupplement(file).catch(error => failure('prDossier.uploadFailed', error))} />}
      </Stack></AccordionDetails>
    </Accordion>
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
