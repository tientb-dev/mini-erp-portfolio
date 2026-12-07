import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Box, Button, IconButton, InputAdornment, Popover, Stack, TextField, Typography, type TextFieldProps } from '@mui/material';
import Calendar from '@mui/icons-material/CalendarTodayOutlined';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { useTranslation } from 'react-i18next';
import { datePlaceholder, formatDocumentDate, parseDocumentDate } from '../utils/document-date';

type Props = Pick<TextFieldProps, 'label' | 'sx' | 'error' | 'id' | 'size' | 'disabled' | 'fullWidth' | 'required' | 'helperText'> & {
  value: string;
  onChange: (value: string) => void;
  onValidityChange?: (valid: boolean) => void;
  textValue?: string;
  onTextChange?: (text: string) => void;
  localeOverride?: string;
  inputLabel?: string;
};

export function DocumentDatePicker({ value, onChange, onValidityChange, error, textValue, onTextChange, localeOverride, inputLabel, ...props }: Props) {
  const { t, i18n } = useTranslation();
  const locale = localeOverride ?? i18n.language;
  const [draft, setDraft] = useState<{ text: string; value: string; locale: string }>();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const text = textValue ?? (draft?.value === value && draft.locale === locale ? draft.text : formatDocumentDate(value, locale));
  const invalid = Boolean(text && !parseDocumentDate(text, locale));
  function update(text: string) {
    const iso = text === '' ? '' : parseDocumentDate(text, locale);
    onTextChange?.(text);
    setDraft({ text, value: iso ?? value, locale });
    onValidityChange?.(iso !== null);
    if (iso !== null && iso !== value) onChange(iso);
  }
  function pick(iso: string) {
    setAnchor(null);
    onTextChange?.(formatDocumentDate(iso, locale));
    setDraft(undefined);
    onValidityChange?.(true);
    onChange(iso);
  }
  return <>
    <TextField {...props} value={text} error={error || invalid} placeholder={datePlaceholder(locale)}
      onChange={event => update(event.target.value)} slotProps={{
        inputLabel: { shrink: true },
        htmlInput: { inputMode: 'numeric', autoComplete: 'off', maxLength: 10, 'aria-label': inputLabel },
        input: { endAdornment: <InputAdornment position="end">
          <IconButton size="small" disabled={props.disabled} aria-label={t('prPhase.openCalendar')} title={t('prPhase.openCalendar')}
            aria-haspopup="dialog" onClick={event => setAnchor(event.currentTarget)}>
            <Calendar sx={{ fontSize: 16 }} />
          </IconButton>
        </InputAdornment> },
      }} />
    {anchor && <Popover open anchorEl={anchor} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
      <MonthCalendar value={parseDocumentDate(text, locale) ?? value} locale={locale} onPick={pick} />
    </Popover>}
  </>;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const dateOf = (iso: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
};

/**
 * Month grid in the app language (UAT R12), replacing the browser's native picker. Monday first; arrows move the focused day,
 * PageUp/PageDown the month, Enter picks, Esc closes (Popover). Works on local calendar dates, as ISO `yyyy-mm-dd`.
 */
export function MonthCalendar({ value, locale, onPick }: { value: string; locale: string; onPick: (iso: string) => void }) {
  const { t } = useTranslation();
  const today = isoOf(new Date());
  const [focused, setFocused] = useState(value && dateOf(value) ? value : today);
  const grid = useRef<HTMLDivElement>(null);
  const current = dateOf(focused)!;
  const year = current.getFullYear(), month = current.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - lead + i));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: locale.startsWith('vi') ? 'narrow' : 'short' }).format(new Date(2024, 0, 1 + i)));
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(current);
  const move = (dayDelta: number, monthDelta = 0) => {
    const next = new Date(year, month + monthDelta, 1);
    const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    setFocused(isoOf(monthDelta ? new Date(next.getFullYear(), next.getMonth(), Math.min(current.getDate(), last))
      : new Date(year, month, current.getDate() + dayDelta)));
  };
  useEffect(() => { grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); }, [focused]);
  const keys: Record<string, () => void> = {
    ArrowLeft: () => move(-1), ArrowRight: () => move(1), ArrowUp: () => move(-7), ArrowDown: () => move(7),
    PageUp: () => move(0, -1), PageDown: () => move(0, 1),
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const action = keys[event.key];
    if (action) { event.preventDefault(); action(); }
  };
  return <Box sx={{ p: 1.5, width: 280 }}>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
      <IconButton size="small" aria-label={t('prPhase.previousMonth')} onClick={() => move(0, -1)}><ChevronLeft fontSize="small" /></IconButton>
      <Typography variant="subtitle2" aria-live="polite" sx={{ textTransform: 'capitalize' }}>{title}</Typography>
      <IconButton size="small" aria-label={t('prPhase.nextMonth')} onClick={() => move(0, 1)}><ChevronRight fontSize="small" /></IconButton>
    </Stack>
    <Box ref={grid} role="group" aria-label={title} onKeyDown={onKeyDown}
      sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.25, textAlign: 'center' }}>
      {weekdays.map(day => <Typography key={day} aria-hidden variant="caption" color="text.secondary"
        sx={{ py: 0.5, fontWeight: 600 }}>{day}</Typography>)}
      {days.map(day => {
        const iso = isoOf(day);
        const selected = iso === value;
        const outside = day.getMonth() !== month;
        return <Box key={iso}>
          <Button size="small" variant={selected ? 'contained' : 'text'} tabIndex={iso === focused ? 0 : -1}
            aria-label={full.format(day)} aria-pressed={selected} aria-current={iso === today ? 'date' : undefined} onClick={() => onPick(iso)}
            sx={{ minWidth: 0, width: 34, height: 32, p: 0, fontWeight: iso === today ? 700 : 400,
              color: selected ? undefined : outside ? 'text.disabled' : 'text.primary',
              ...(iso === today && !selected && { outline: 1, outlineColor: 'primary.main', outlineOffset: -1 }) }}>
            {day.getDate()}
          </Button>
        </Box>;
      })}
    </Box>
    <Stack direction="row" sx={{ justifyContent: 'flex-end', mt: 1 }}>
      <Button size="small" onClick={() => onPick(today)}>{t('prPhase.today')}</Button>
    </Stack>
  </Box>;
}
