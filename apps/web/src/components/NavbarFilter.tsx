import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';

interface FilterOption {
  value: string;
  label: string;
}

interface NavbarFilterProps {
  label: string;
  value: string;
  options: FilterOption[];
  icon: LucideIcon;
  onChange: (value: string) => void;
  emptyLabel?: string;
}

// Watermelon Dropdown Menu 12's outline trigger, icon header and grouped rows.
export default function NavbarFilter({ label, value, options, icon: Icon, onChange, emptyLabel }: NavbarFilterProps) {
  const selectedLabel = options.find((option) => option.value === value)?.label ?? emptyLabel;

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="tp-select-pill tp-filter-trigger" disabled={!options.length} aria-label={`${label}: ${selectedLabel}`}>
        <span>{selectedLabel}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="tp-filter-menu" align="start" sideOffset={8} collisionPadding={12}>
          <Menu.Label className="tp-filter-heading">
            <span className="tp-filter-icon"><Icon size={17} aria-hidden="true" /></span>
            <span>{label}</span>
          </Menu.Label>
          <Menu.RadioGroup value={value} onValueChange={onChange} aria-label={label}>
            {options.map((option) => (
              <Menu.RadioItem key={option.value} value={option.value} className="tp-filter-option">
                <span>{option.label}</span>
                <Menu.ItemIndicator className="tp-filter-check"><Check size={15} aria-hidden="true" /></Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
