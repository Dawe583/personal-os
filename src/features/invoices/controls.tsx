"use client";

import { ComboBox } from "@heroui/react/combo-box";
import { Input } from "@heroui/react/input";
import { Label } from "@heroui/react/label";
import { ListBox } from "@heroui/react/list-box";
import { Radio } from "@heroui/react/radio";
import { RadioGroup } from "@heroui/react/radio-group";
import { Select } from "@heroui/react/select";
import { motion } from "motion/react";
import { useId } from "react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Portaled controls need the same semantic tokens as the Invoices page.
export const INVOICE_THEME = "invoice-theme";

export function InvoiceSelect({ label, value, onChange, options, className, hideLabel = false, placeholder, isDisabled }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (string | { id: string; label: string })[];
  className?: string;
  hideLabel?: boolean;
  placeholder?: string;
  isDisabled?: boolean;
}) {
  return (
    <Select aria-label={hideLabel ? label : undefined} isDisabled={isDisabled} value={value} onChange={(key) => { if (key !== null) onChange(String(key)); }} placeholder={placeholder ?? label} className={cn("min-w-0", className)}>
      {!hideLabel && <Label>{label}</Label>}
      <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
      <Select.Popover className={INVOICE_THEME}>
        <ListBox>{options.map((option) => {
          const id = typeof option === "string" ? option : option.id;
          const text = typeof option === "string" ? option : option.label;
          return <ListBox.Item key={id} id={id} textValue={text}><Label>{text}</Label><ListBox.ItemIndicator /></ListBox.Item>;
        })}</ListBox>
      </Select.Popover>
    </Select>
  );
}

export function ClientPicker({ label, value, onChange, clients, autoFocus }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  clients: readonly string[];
  autoFocus?: boolean;
}) {
  return (
    <ComboBox allowsCustomValue inputValue={value} onInputChange={onChange} className="min-w-0" menuTrigger="input">
      <Label>{label}</Label>
      <ComboBox.InputGroup>
        <Input maxLength={200} autoFocus={autoFocus} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover className={INVOICE_THEME}>
        <ListBox items={clients.map((client) => ({ id: client }))}>
          {(client) => <ListBox.Item id={client.id} textValue={client.id}><Label>{client.id}</Label><ListBox.ItemIndicator /></ListBox.Item>}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}

export function InvoiceSegments<T extends string>({ label, value, onChange, options }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <RadioGroup aria-label={label} orientation="horizontal" value={value} onChange={(next) => { const option = options.find((option) => option.value === next); if (option) onChange(option.value); }} className="invoice-segments">
      {options.map((option) => <Radio key={option.value} value={option.value} onFocus={(event) => event.currentTarget.closest(".radio")?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })}><Radio.Content>{option.value === value && <motion.span aria-hidden layoutId={`segments-${id}`} className="segment-indicator" transition={spring.indicator} />}<Label>{option.label}</Label></Radio.Content></Radio>)}
    </RadioGroup>
  );
}
