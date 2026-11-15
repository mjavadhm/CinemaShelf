import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import type { ReactNode } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectFieldProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  className?: string;
  active?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  compact?: boolean;
}

/** Shared, keyboard-accessible select with a viewport-aware portaled menu. */
export function SelectField({
  id,
  value,
  onValueChange,
  options,
  label,
  className = "",
  active = false,
  disabled = false,
  icon,
  compact = false,
}: SelectFieldProps) {
  return (
    <Select.Root
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
    >
      <Select.Trigger
        id={id}
        aria-label={label}
        className={`ui-select-trigger ${compact ? "ui-select-compact" : ""} ${className}`}
        data-active={active}
      >
        {icon && (
          <span className="ui-select-leading" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="ui-select-value">
          <Select.Value />
        </span>
        <Select.Icon className="ui-select-chevron">
          <ChevronDown size={15} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="ui-select-menu"
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          align="start"
        >
          <Select.ScrollUpButton className="ui-select-scroll">
            <ChevronUp size={14} />
          </Select.ScrollUpButton>
          <Select.Viewport className="ui-select-viewport">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className="ui-select-option"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="ui-select-check">
                  <Check size={15} aria-hidden="true" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="ui-select-scroll">
            <ChevronDown size={14} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
