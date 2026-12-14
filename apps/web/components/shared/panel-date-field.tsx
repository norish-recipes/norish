"use client";

import type { DateValue } from "@internationalized/date";
import { PanelPortal } from "@/components/Panel/Panel";
import { Calendar, DateField, DatePicker, Label } from "@heroui/react";

/** A date field with its calendar, inside a Panel. */
export function PanelDateField({
  label,
  name,
  value,
  isRequired,
  onChange,
}: {
  label: string;
  name: string;
  value: DateValue | null;
  isRequired?: boolean;
  onChange: (value: DateValue | null) => void;
}) {
  return (
    <DatePicker
      className="w-full"
      isRequired={isRequired}
      name={name}
      value={value}
      onChange={onChange}
    >
      <Label>{label}</Label>
      <DateField.Group fullWidth variant="secondary">
        <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger>
            <DatePicker.TriggerIndicator />
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <PanelPortal>
        <DatePicker.Popover>
          <Calendar aria-label={label}>
            <Calendar.Header>
              <Calendar.YearPickerTrigger>
                <Calendar.YearPickerTriggerHeading />
                <Calendar.YearPickerTriggerIndicator />
              </Calendar.YearPickerTrigger>
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>
                {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
              </Calendar.GridHeader>
              <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
            </Calendar.Grid>
            <Calendar.YearPickerGrid>
              <Calendar.YearPickerGridBody>
                {({ year }) => <Calendar.YearPickerCell year={year} />}
              </Calendar.YearPickerGridBody>
            </Calendar.YearPickerGrid>
          </Calendar>
        </DatePicker.Popover>
      </PanelPortal>
    </DatePicker>
  );
}
