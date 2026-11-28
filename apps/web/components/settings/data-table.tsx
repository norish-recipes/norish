"use client";

import type { ReactNode } from "react";
import { Table } from "@heroui/react";

interface DataTableColumn<Row> {
  key: string;
  label: ReactNode;
  /** Exactly one column should be the row header for accessibility */
  isRowHeader?: boolean;
  /**
   * Horizontal alignment for the whole column, heading included. A column of
   * icon buttons reads as a stray cluster when its cells are pushed one way
   * and the heading above them stays where the text columns start.
   */
  align?: "start" | "center" | "end";
  /** Cell-only styling. Alignment belongs in `align`, so the heading follows. */
  className?: string;
  /**
   * Drops the column below `sm`. A phone has room for about two columns, and
   * a table wider than that scrolls sideways with no hint that it does — so
   * the columns a reader scans by stay and the rest wait for a wider screen.
   * Only for detail a row already leads to somewhere else, never the only
   * place a fact appears.
   */
  hideOnNarrow?: boolean;
  render: (row: Row) => ReactNode;
}

interface DataTableProps<Row> {
  "aria-label": string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Makes rows clickable */
  onRowAction?: (row: Row) => void;
  /** Rendered inside the table body when there are no rows */
  emptyState?: ReactNode;
  /** Extra `data-*` attributes for a row, for tests and styling hooks. */
  rowProps?: (row: Row) => Record<`data-${string}`, string | undefined>;
}

const ALIGNMENT = { start: null, center: "text-center", end: "text-right" } as const;

// Hidden by media query rather than by dropping the column, so the table
// does not rebuild itself around a breakpoint the server cannot know.
function sharedClass<Row>(column: DataTableColumn<Row>) {
  return (
    [ALIGNMENT[column.align ?? "start"], column.hideOnNarrow ? "hidden sm:table-cell" : null]
      .filter(Boolean)
      .join(" ") || undefined
  );
}

function columnClass<Row>(column: DataTableColumn<Row>) {
  return [column.className, sharedClass(column)].filter(Boolean).join(" ") || undefined;
}

/**
 * Shared table look for settings/admin cards (API tokens, site auth
 * tokens, job queues, ...). Wraps the HeroUI Table boilerplate so all
 * tables render consistently.
 */
export default function DataTable<Row>({
  "aria-label": ariaLabel,
  columns,
  rows,
  rowKey,
  onRowAction,
  emptyState,
  rowProps,
}: DataTableProps<Row>) {
  return (
    <Table>
      <Table.ScrollContainer>
        <Table.Content aria-label={ariaLabel}>
          <Table.Header>
            {columns.map((column) => (
              <Table.Column
                key={column.key}
                className={sharedClass(column)}
                id={column.key}
                isRowHeader={column.isRowHeader}
              >
                {column.label}
              </Table.Column>
            ))}
          </Table.Header>
          <Table.Body renderEmptyState={emptyState ? () => emptyState : undefined}>
            {rows.map((row) => (
              <Table.Row
                key={rowKey(row)}
                className={onRowAction ? "cursor-pointer" : undefined}
                id={rowKey(row)}
                onAction={onRowAction ? () => onRowAction(row) : undefined}
                {...rowProps?.(row)}
              >
                {columns.map((column) => (
                  // The `row:column` key a dynamic collection gives a cell, not a generated one.
                  <Table.Cell
                    key={column.key}
                    className={columnClass(column)}
                    id={`${rowKey(row)}:${column.key}`}
                  >
                    {column.render(row)}
                  </Table.Cell>
                ))}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
