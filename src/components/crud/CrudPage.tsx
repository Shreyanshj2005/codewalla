import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import {
  ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, ChevronsUpDown, Download, Loader2, type LucideIcon, MoreHorizontal, Pencil, Plus,
  Search, Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState, ErrorState, PageHeader } from "@/components/common";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { db, downloadCsv, friendlyError, type Row } from "@/lib/db";
import type { PortalSearch } from "@/lib/nav";
import { useMe, type ActiveMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const routeApi = getRouteApi("/_authenticated/$portal/$page");
const PAGE_SIZE = 10;

// A database query being built; one engine serves every table, so it is untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Q = any;

export type Option = { value: string; label: string };

export type Relation = {
  table: string;
  select?: string;
  label: (r: Row) => string;
  order?: string;
  /** Optional key to isolate cached results when a custom filter is used. */
  cacheKey?: string;
  /** Names of other fields this list depends on; it reloads and clears when they change. */
  deps?: string[];
  filter?: (q: Q, values: Row, me: ActiveMe) => Q;
  /** Optional client-side filter applied to fetched rows (useful when filtering across joined fields). */
  clientFilter?: (rows: Row[], values: Row, me: ActiveMe) => Row[];
};

export type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "textarea" | "number" | "date" | "time" | "datetime" | "select" | "relation" | "file";
  required?: boolean;
  options?: Option[];
  relation?: Relation;
  only?: "create" | "edit";
  default?: string | number;
  placeholder?: string;
  help?: string;
  min?: number;
  max?: number;
  /** Kept out of the saved record; `beforeSave` decides what to do with it. */
  virtual?: boolean;
  full?: boolean;
};

export type Column = {
  label: string;
  value: (r: Row) => string | number | null | undefined;
  render?: (r: Row) => ReactNode;
  /** Database column to sort by when the header is clicked. */
  sort?: string;
  className?: string;
};

export type RowAction = {
  label: string;
  icon?: LucideIcon;
  show?: (r: Row) => boolean;
  run: (r: Row) => Promise<void> | void;
  success?: string;
};

export type FilterDef = { key: string; label: string; options: Option[]; apply: (q: Q, value: string) => Q };

export type CrudConfig = {
  id: string;
  title?: string;
  description?: string;
  table: string;
  /** Read from this summary instead of the table (writes still go to the table). */
  view?: string;
  select?: string;
  rowKey?: (r: Row) => string;
  tieBreaker?: string | null;
  orderBy?: { column: string; ascending?: boolean };
  searchColumns?: string[];
  searchPlaceholder?: string;
  filter?: (q: Q, me: ActiveMe) => Q;
  filters?: FilterDef[];
  columns: Column[];
  fields?: Field[];
  canCreate?: boolean;
  canEdit?: boolean | ((r: Row) => boolean);
  canDelete?: boolean | ((r: Row) => boolean);
  noun: string;
  toForm?: (r: Row) => Row;
  beforeSave?: (payload: Row, ctx: { me: ActiveMe; values: Row; editing: Row | null }) => Promise<Row> | Row;
  onCreate?: (payload: Row, values: Row) => Promise<void>;
  onUpdate?: (row: Row, payload: Row, values: Row) => Promise<void>;
  rowActions?: RowAction[];
  emptyText?: string;
  exportName?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function useUrlState() {
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const update = (next: { q?: string | null; p?: number | null; tab?: string | null }) =>
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => {
        const o: PortalSearch = { ...prev };
        if ("q" in next) {
          if (next.q) o.q = next.q;
          else delete o.q;
        }
        if ("p" in next) {
          if (next.p && next.p > 1) o.p = next.p;
          else delete o.p;
        }
        if ("tab" in next) {
          if (next.tab) o.tab = next.tab;
          else delete o.tab;
        }
        return o;
      },
    });
  return { search, update };
}

export function RelationSelect({ relation, value, onChange, values, placeholder, id, disabled }: {
  relation: Relation; value: string; onChange: (v: string) => void; values: Row; placeholder?: string; id?: string; disabled?: boolean;
}) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const deps = (relation.deps ?? []).map((d) => values[d] ?? "");
  const options = useQuery({
    queryKey: ["relation", relation.table, relation.select ?? "*", relation.order ?? "", relation.cacheKey ?? (relation.filter ? "filtered" : "all"), me.userId, ...deps],
    queryFn: async () => {
      let q: Q = db.from(relation.table).select(relation.select ?? "*").limit(500);
      if (relation.filter) q = relation.filter(q, values, me);
      if (relation.order) q = q.order(relation.order);
      const { data, error } = await q;
      if (error) throw error;
      const rows = relation.clientFilter ? relation.clientFilter(data as Row[], values, me) : (data as Row[]);
      return rows.map((r) => ({ value: String(r.id), label: relation.label(r) }));
    },
  });
  const current = options.data?.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className="w-full justify-between font-normal">
          <span className={cn("truncate", !current && "text-muted-foreground")}>
            {current?.label ?? (options.isLoading ? "Loading…" : (placeholder ?? "Select…"))}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-56 p-0" align="start">
        <Command>
          <CommandInput placeholder="Type to filter…" />
          <CommandList>
            <CommandEmpty>{options.isError ? "Couldn't load the list." : "Nothing to choose from yet."}</CommandEmpty>
            <CommandGroup>
              {options.data?.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`${o.label} ${o.value}`}
                  onSelect={() => {
                    onChange(o.value === value ? "" : o.value);
                    setOpen(false);
                  }}
                >
                  <Check className={cn(o.value === value ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function FieldInput({ field, values, setValue, idPrefix }: { field: Field; values: Row; setValue: (name: string, v: unknown) => void; idPrefix: string }) {
  const id = `${idPrefix}-${field.name}`;
  const v = values[field.name] ?? "";
  const type = field.type ?? "text";
  if (type === "textarea")
    return <Textarea id={id} rows={3} required={field.required} placeholder={field.placeholder} value={v} onChange={(e) => setValue(field.name, e.target.value)} />;
  if (type === "select")
    return (
      <Select value={String(v)} onValueChange={(x) => setValue(field.name, x)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={field.placeholder ?? "Select…"} />
        </SelectTrigger>
        <SelectContent>
          {field.options?.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  if (type === "relation" && field.relation)
    return <RelationSelect id={id} relation={field.relation} value={String(v)} values={values} onChange={(x) => setValue(field.name, x)} {...(field.placeholder ? { placeholder: field.placeholder } : {})} />;
  if (type === "file")
    return <Input id={id} type="file" required={field.required} onChange={(e) => setValue(field.name, e.target.files?.[0] ?? null)} />;
  return (
    <Input
      id={id}
      type={type === "datetime" ? "datetime-local" : type}
      required={field.required}
      placeholder={field.placeholder}
      min={field.min}
      max={field.max}
      step={type === "number" ? "any" : undefined}
      autoComplete={type === "password" ? "new-password" : "off"}
      value={v}
      onChange={(e) => setValue(field.name, e.target.value)}
    />
  );
}

/** Turns form values into a record ready to save: empty becomes blank, numbers and dates are converted. */
export function toPayload(fields: Field[], values: Row): Row {
  const out: Row = {};
  for (const f of fields) {
    if (f.virtual || f.type === "file") continue;
    const raw = values[f.name];
    if (raw === "" || raw === undefined || raw === null) out[f.name] = null;
    else if (f.type === "number") out[f.name] = Number(raw);
    else if (f.type === "datetime") out[f.name] = new Date(raw).toISOString();
    else out[f.name] = typeof raw === "string" ? raw.trim() : raw;
  }
  return out;
}

export function missingField(fields: Field[], values: Row): Field | undefined {
  return fields.find((f) => f.required && (values[f.name] === "" || values[f.name] === undefined || values[f.name] === null));
}

export function CrudPage({ config, header }: { config: CrudConfig; header?: ReactNode }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const { search, update } = useUrlState();
  const q = (search.q ?? "").replace(/[%,()]/g, "");
  const page = Math.max(1, search.p ?? 1);
  const [text, setText] = useState(search.q ?? "");
  const [sort, setSort] = useState(config.orderBy ?? { column: "created_at", ascending: false });
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [values, setValues] = useState<Row>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => setText(search.q ?? ""), [search.q]);
  useEffect(() => {
    if (text === (search.q ?? "")) return;
    const t = setTimeout(() => update({ q: text.trim() || null, p: null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const source = config.view ?? config.table;
  const rowKey = config.rowKey ?? ((r: Row) => String(r.id));
  const tie = config.tieBreaker === undefined ? "id" : config.tieBreaker;

  const build = (withCount: boolean): Q => {
    let query: Q = db.from(source).select(config.select ?? "*", withCount ? { count: "exact" } : undefined);
    if (config.filter) query = config.filter(query, me);
    for (const f of config.filters ?? []) {
      const v = filterValues[f.key];
      if (v && v !== "all") query = f.apply(query, v);
    }
    if (q && config.searchColumns?.length) query = query.or(config.searchColumns.map((c) => `${c}.ilike.%${q}%`).join(","));
    query = query.order(sort.column, { ascending: sort.ascending ?? false });
    if (tie && tie !== sort.column) query = query.order(tie);
    return query;
  };

  const queryKey = ["crud", config.id, q, page, sort, filterValues];
  const list = useQuery({
    queryKey,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const from = (page - 1) * PAGE_SIZE;
      const { data, error, count } = await build(true).range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data as Row[], count: (count as number | null) ?? 0 };
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["crud"] });

  const fields = useMemo(() => (config.fields ?? []).filter((f) => !f.only || f.only === (editing ? "edit" : "create")), [config.fields, editing]);
  const can = (rule: boolean | ((r: Row) => boolean) | undefined, r: Row) => (typeof rule === "function" ? rule(r) : !!rule);

  const openCreate = () => {
    const init: Row = {};
    for (const f of config.fields ?? []) if (f.default !== undefined) init[f.name] = f.default;
    setEditing(null);
    setValues(init);
    setFormOpen(true);
  };
  const openEdit = (r: Row) => {
    const init: Row = config.toForm ? config.toForm(r) : {};
    if (!config.toForm)
      for (const f of config.fields ?? []) {
        const v = r[f.name];
        init[f.name] = v == null ? "" : f.type === "datetime" ? toLocalInput(v) : f.type === "time" ? String(v).slice(0, 5) : v;
      }
    setEditing(r);
    setValues(init);
    setFormOpen(true);
  };
  const setValue = (name: string, v: unknown) =>
    setValues((prev: Row) => {
      const next = { ...prev, [name]: v };
      for (const f of config.fields ?? []) if (f.relation?.deps?.includes(name)) next[f.name] = "";
      return next;
    });

  async function save(e: FormEvent) {
    e.preventDefault();
    const missing = missingField(fields, values);
    if (missing) return void toast.error(`Please fill in "${missing.label}".`);
    setSaving(true);
    try {
      let payload = toPayload(fields, values);
      if (config.beforeSave) payload = await config.beforeSave(payload, { me, values, editing });
      if (editing) {
        if (config.onUpdate) await config.onUpdate(editing, payload, values);
        else {
          const { error } = await db.from(config.table).update(payload).eq("id", editing.id);
          if (error) throw error;
        }
      } else if (config.onCreate) await config.onCreate(payload, values);
      else {
        const { error } = await db.from(config.table).insert(payload);
        if (error) throw error;
      }
      toast.success(`${config.noun} ${editing ? "updated" : "added"}.`);
      setFormOpen(false);
      await refresh();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    const { error } = await db.from(config.table).delete().eq("id", deleting.id);
    if (error) toast.error(friendlyError(error));
    else {
      toast.success(`${config.noun} deleted.`);
      if (list.data?.rows.length === 1 && page > 1) update({ p: page - 1 });
      await refresh();
    }
    setDeleting(null);
  }

  async function runAction(a: RowAction, r: Row) {
    try {
      await a.run(r);
      if (a.success) toast.success(a.success);
      await refresh();
    } catch (err) {
      toast.error(friendlyError(err));
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const all: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await build(false).range(from, from + 999);
        if (error) throw error;
        all.push(...(data as Row[]));
        if ((data as Row[]).length < 1000) break;
      }
      downloadCsv(config.exportName ?? config.id, config.columns.map((c) => c.label), all.map((r) => config.columns.map((c) => c.value(r))));
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setExporting(false);
    }
  }

  const rows = list.data?.rows ?? [];
  const count = list.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const hasActions = (r: Row) => can(config.canEdit, r) || can(config.canDelete, r) || (config.rowActions ?? []).some((a) => !a.show || a.show(r));
  const anyActions = !!config.canEdit || !!config.canDelete || !!config.rowActions?.length;

  return (
    <div>
      {config.title && <PageHeader title={config.title} description={config.description} />}
      {header}
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          {config.searchColumns?.length ? (
            <div className="relative min-w-40 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input aria-label={`Search ${config.noun.toLowerCase()}s`} className="pl-8" placeholder={config.searchPlaceholder ?? "Search…"} value={text} onChange={(e) => setText(e.target.value)} />
            </div>
          ) : null}
          {config.filters?.map((f) => (
            <Select
              key={f.key}
              value={filterValues[f.key] ?? "all"}
              onValueChange={(v) => {
                setFilterValues((prev) => ({ ...prev, [f.key]: v }));
                update({ p: null });
              }}
            >
              <SelectTrigger className="w-auto min-w-36" aria-label={f.label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{f.label}: All</SelectItem>
                {f.options.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={exporting || count === 0}>
              {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export CSV
            </Button>
            {config.canCreate && (
              <Button size="sm" onClick={openCreate}>
                <Plus /> Add {config.noun.toLowerCase()}
              </Button>
            )}
          </div>
        </div>

        {list.isError ? (
          <ErrorState message={friendlyError(list.error)} onRetry={() => void list.refetch()} />
        ) : list.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={q ? "No matches" : `No ${config.noun.toLowerCase()}s yet`}
            text={q ? "Try a different search." : config.emptyText}
            action={config.canCreate && !q ? <Button size="sm" onClick={openCreate}><Plus /> Add {config.noun.toLowerCase()}</Button> : undefined}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {config.columns.map((c) => (
                  <TableHead key={c.label} className={c.className}>
                    {c.sort ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-foreground"
                        onClick={() => setSort((s) => ({ column: c.sort as string, ascending: s.column === c.sort ? !s.ascending : true }))}
                      >
                        {c.label}
                        {sort.column === c.sort ? (sort.ascending ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />) : <ChevronsUpDown className="size-3.5 opacity-40" />}
                      </button>
                    ) : (
                      c.label
                    )}
                  </TableHead>
                ))}
                {anyActions && <TableHead className="w-12 text-right"><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className={cn(list.isPlaceholderData && "opacity-60")}>
              {rows.map((r) => (
                <TableRow key={rowKey(r)}>
                  {config.columns.map((c) => (
                    <TableCell key={c.label} className={c.className}>
                      {c.render ? c.render(r) : (c.value(r) ?? "—")}
                    </TableCell>
                  ))}
                  {anyActions && (
                    <TableCell className="text-right">
                      {hasActions(r) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label="Row actions">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {(config.rowActions ?? []).filter((a) => !a.show || a.show(r)).map((a) => (
                              <DropdownMenuItem key={a.label} onSelect={() => void runAction(a, r)}>
                                {a.icon && <a.icon />} {a.label}
                              </DropdownMenuItem>
                            ))}
                            {can(config.canEdit, r) && (
                              <DropdownMenuItem onSelect={() => openEdit(r)}>
                                <Pencil /> Edit
                              </DropdownMenuItem>
                            )}
                            {can(config.canDelete, r) && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(r)}>
                                  <Trash2 /> Delete
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {count > 0 && (
          <div className="flex items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
            <span>
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, count)} of {count}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => update({ p: page - 1 })}>
                <ChevronLeft />
              </Button>
              <span className="px-2 tabular-nums">Page {page} of {pages}</span>
              <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page >= pages} onClick={() => update({ p: page + 1 })}>
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={(o) => !saving && setFormOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${config.noun.toLowerCase()}` : `Add ${config.noun.toLowerCase()}`}</DialogTitle>
            <DialogDescription>Fields marked * are required.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.name} className={cn("space-y-1.5", (f.full || f.type === "textarea") && "sm:col-span-2")}>
                <Label htmlFor={`${config.id}-${f.name}`}>
                  {f.label}
                  {f.required && " *"}
                </Label>
                <FieldInput field={f} values={values} setValue={setValue} idPrefix={config.id} />
                {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
              </div>
            ))}
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="animate-spin" />} {editing ? "Save changes" : `Add ${config.noun.toLowerCase()}`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this {config.noun.toLowerCase()}?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void remove()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Several lists on one page; the open tab is kept in the address bar. */
export function TabsPage({ title, description, tabs }: { title: string; description?: string; tabs: { key: string; label: string; render: () => ReactNode }[] }) {
  const { search, update } = useUrlState();
  const active = tabs.find((t) => t.key === search.tab) ?? tabs[0];
  if (!active) return null;
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Tabs value={active.key} onValueChange={(tab) => update({ tab, q: null, p: null })} className="mb-4">
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div key={active.key}>{active.render()}</div>
    </div>
  );
}
