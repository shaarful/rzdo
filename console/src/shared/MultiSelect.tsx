import Checkbox from '@mui/material/Checkbox'
import Divider from '@mui/material/Divider'
import FormControl from '@mui/material/FormControl'
import InputLabel from '@mui/material/InputLabel'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import type { SxProps, Theme } from '@mui/material/styles'
import { useId } from 'react'

export interface Option {
  value: string
  label: string
}

const ANY = '__any__'

/** A dropdown of checkboxes. An empty selection means "any". */
export function MultiSelect({
  label,
  options,
  selected,
  onChange,
  disabled,
  sx,
}: {
  label: string
  options: Option[]
  selected: string[]
  onChange: (values: string[]) => void
  disabled?: boolean
  sx?: SxProps<Theme>
}) {
  const id = useId()
  const anyLabel = `All ${label.toLowerCase()}`
  const summary =
    selected.length === 0
      ? anyLabel
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? selected[0])
        : `${selected.length} ${label.toLowerCase()}`

  return (
    <FormControl disabled={disabled} sx={[{ minWidth: 168, maxWidth: 260 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <InputLabel id={`${id}-label`} shrink>
        {label}
      </InputLabel>
      <Select<string[]>
        labelId={`${id}-label`}
        label={label}
        notched
        multiple
        displayEmpty
        value={selected}
        renderValue={() => summary}
        onChange={(event) => {
          const values = event.target.value as string[]
          onChange(values.includes(ANY) ? [] : values)
        }}
        sx={selected.length ? { '& .MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' } } : undefined}
        MenuProps={{ slotProps: { paper: { sx: { maxHeight: 380, minWidth: 220 } } } }}
      >
        <MenuItem value={ANY} dense>
          <Checkbox size="small" checked={selected.length === 0} sx={{ p: 0.5, mr: 1 }} />
          <ListItemText primary={anyLabel} />
        </MenuItem>
        <Divider />
        {options.length === 0 && (
          <MenuItem disabled dense>
            Nothing to choose yet
          </MenuItem>
        )}
        {options.map((option) => (
          <MenuItem key={option.value} value={option.value} dense>
            <Checkbox size="small" checked={selected.includes(option.value)} sx={{ p: 0.5, mr: 1 }} />
            <ListItemText primary={option.label} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  )
}
