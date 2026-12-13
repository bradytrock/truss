"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  EllipsisVertical,
  GripVertical,
  LayoutGrid,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { HomePulse } from "@/components/home-pulse";
import { CategoryGlyph, HomeWidget, WIDGET_HREF, type HomeWidgetData } from "@/components/home-widgets";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  HOME_LAYOUT_SCOPE_LABELS,
  HOME_TEMPLATES,
  HOME_WIDGET_CATEGORIES,
  HOME_WIDGET_CATEGORY_LABELS,
  HOME_WIDGET_SIZES,
  addHomeWidget,
  applyHomeTemplate,
  availableHomeWidgets,
  clearHomeLayout,
  defaultHomeLayoutFor,
  filterHomeLibrary,
  homeLayoutScopesFor,
  homeViewLabel,
  activeHomeTemplate,
  homeWidget,
  homeWidgetSizeClass,
  loadHomeLayout,
  matchingTemplate,
  moveHomeWidget,
  removeHomeWidget,
  reorderHomeWidgets,
  resizeHomeWidget,
  saveHomeLayout,
  visibleHomeWidgets,
  type HomeLayout,
  type HomeLayoutScope,
  type HomeLibraryFilter,
  type HomeTemplateId,
  type HomeWidgetDefinition,
  type HomeWidgetId,
  type HomeWidgetPlacement,
  type HomeWidgetSize,
} from "@/lib/home-widgets";
import type { SeatRole } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIZE_LABELS: Record<HomeWidgetSize, string> = { S: "Small", M: "Medium", L: "Large" };

export function HomeDashboard({
  data,
  companyId,
  staffId,
  role,
}: {
  data: HomeWidgetData;
  companyId: string;
  staffId: string;
  role: SeatRole | undefined;
}) {
  const [saved, setSaved] = useState(() => loadHomeLayout({ companyId, staffId, role }));
  const [draft, setDraft] = useState<HomeLayout | null>(null);
  const [saveScope, setSaveScope] = useState<HomeLayoutScope>("me");
  const scopes = homeLayoutScopesFor(role);
  const available = useMemo(() => availableHomeWidgets(role), [role]);
  const layout = draft ?? saved.layout;
  const widgets = useMemo(() => visibleHomeWidgets(layout, role), [layout, role]);
  const editing = draft !== null;

  function persist(next: HomeLayout, scope: HomeLayoutScope = "me") {
    saveHomeLayout({ companyId, staffId, scope, layout: next });
    if (scope !== "me") clearHomeLayout({ companyId, staffId, scope: "me" });
    setSaved({ layout: next, scope });
  }

  function startEditing() {
    setDraft({ ...saved.layout, widgets: saved.layout.widgets.map((widget) => ({ ...widget })) });
    setSaveScope(saved.scope && scopes.includes(saved.scope) ? saved.scope : "me");
  }

  function finishEditing() {
    if (!draft) return;
    persist({ ...draft, template: matchingTemplate(draft.widgets) }, saveScope);
    setDraft(null);
    toast.success(
      saveScope === "me"
        ? "Home layout saved."
        : `Home layout saved for ${HOME_LAYOUT_SCOPE_LABELS[saveScope].toLowerCase()}.`,
    );
  }

  function chooseTemplate(id: HomeTemplateId) {
    const next = applyHomeTemplate(id);
    if (editing) setDraft(next);
    else {
      persist(next);
      toast.success(`Switched to the ${homeViewLabel(next)} view.`);
    }
  }

  function update(mutate: (current: HomeLayout) => HomeLayout) {
    if (editing) setDraft((current) => (current ? mutate(current) : current));
    else persist(mutate(saved.layout));
  }

  const dateLabel = data.now.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const viewLabel = homeViewLabel(layout);
  const onHome = (id: HomeWidgetId, fallback: string) =>
    widgets.some((widget) => widget.id === id) ? `#home-${id}` : fallback;
  const pulseHrefs = {
    signed: onHome("monthPacing", "/reports"),
    needs: onHome("needsYou", "/tasks"),
    today: onHome("todayAgenda", "/calendar"),
    proposals: onHome("proposalsToChase", "/estimates"),
  };

  return (
    <div className="space-y-4">
      {editing && draft ? (
        <EditBar
          count={draft.widgets.length}
          scopes={scopes}
          scope={saveScope}
          onScope={setSaveScope}
          onReset={() => setDraft(defaultHomeLayoutFor(role))}
          onCancel={() => setDraft(null)}
          onDone={finishEditing}
        />
      ) : (
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-[2.35rem] leading-none font-normal tracking-tight text-foreground sm:text-[2.7rem]">
              {data.desk.greeting}
            </h1>
            <p className="mt-1.5 text-[13px] text-muted-foreground">
              {dateLabel} · {viewLabel} view
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger className={toolbarGhost}>
                View: {viewLabel}
                <ChevronDown className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-60">
                <DropdownMenuLabel>Start from a template</DropdownMenuLabel>
                {HOME_TEMPLATES.map((template) => (
                  <DropdownMenuItem key={template.id} onClick={() => chooseTemplate(template.id)}>
                    <span className="flex-1">{template.label}</span>
                    {activeHomeTemplate(layout.widgets) === template.id ? <Check className="size-3.5" /> : null}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={startEditing}>Edit layout…</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" className={toolbarGhost} onClick={startEditing}>
              Edit layout
            </button>
            <button type="button" className={toolbarSolid} onClick={startEditing}>
              <Plus className="size-3.5" />
              Add widget
            </button>
          </div>
        </header>
      )}

      {editing && draft ? (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-4">
            <TemplateRow active={activeHomeTemplate(draft.widgets)} onChoose={chooseTemplate} />
            <EditGrid
              layout={draft}
              onChange={setDraft}
            />
          </div>
          <WidgetLibrary
            widgets={available}
            added={new Set(draft.widgets.map((widget) => widget.id))}
            onAdd={(id) => setDraft((current) => (current ? addHomeWidget(current, id) : current))}
            onRemove={(id) => setDraft((current) => (current ? removeHomeWidget(current, id) : current))}
          />
        </div>
      ) : (
        <>
        <HomePulse desk={data.desk} hrefs={pulseHrefs} />
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-12">
          {widgets.map((placement) => (
            <div
              key={placement.id}
              id={`home-${placement.id}`}
              className={cn("min-w-0 scroll-mt-4", homeWidgetSizeClass(placement.size))}
            >
              <HomeWidget
                id={placement.id}
                size={placement.size}
                data={data}
                menu={
                  <WidgetMenu
                    placement={placement}
                    onResize={(size) => update((current) => resizeHomeWidget(current, placement.id, size))}
                    onRemove={() => {
                      update((current) => removeHomeWidget(current, placement.id));
                      toast.success(`${homeWidget(placement.id).label} is off your Home.`);
                    }}
                    onEdit={startEditing}
                  />
                }
              />
            </div>
          ))}
          <AddWidgetTile
            suggestions={available.filter((widget) => !layout.widgets.some((item) => item.id === widget.id))}
            empty={widgets.length === 0}
            onBrowse={startEditing}
          />
        </div>
        </>
      )}
    </div>
  );
}

const toolbarGhost =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 text-[13px] font-medium text-foreground hover:bg-muted";
const toolbarSolid =
  "inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[13px] font-medium text-white hover:bg-black";

/* ---------- View mode pieces ---------- */

function WidgetMenu({
  placement,
  onResize,
  onRemove,
  onEdit,
}: {
  placement: HomeWidgetPlacement;
  onResize: (size: HomeWidgetSize) => void;
  onRemove: () => void;
  onEdit: () => void;
}) {
  const router = useRouter();
  const definition = homeWidget(placement.id);
  const link = WIDGET_HREF[placement.id];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={`${definition.label} options`}
      >
        <EllipsisVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {link ? <DropdownMenuItem onClick={() => router.push(link.href)}>{link.label}</DropdownMenuItem> : null}
        {definition.sizes.length > 1 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Size</DropdownMenuLabel>
            {definition.sizes.map((size) => (
              <DropdownMenuItem key={size} onClick={() => onResize(size)}>
                <span className="flex-1">{SIZE_LABELS[size]}</span>
                {placement.size === size ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onEdit}>Edit layout…</DropdownMenuItem>
        <DropdownMenuItem onClick={onRemove} variant="destructive">
          Remove from Home
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AddWidgetTile({
  suggestions,
  empty,
  onBrowse,
}: {
  suggestions: HomeWidgetDefinition[];
  empty: boolean;
  onBrowse: () => void;
}) {
  const names = [...suggestions]
    .sort((left, right) => Number(right.ready) - Number(left.ready))
    .slice(0, 5)
    .map((widget) => widget.label);
  return (
    <div className={cn("min-w-0", empty ? "md:col-span-2 lg:col-span-12" : homeWidgetSizeClass("S"))}>
      <div className="flex h-full min-h-[11rem] flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 px-6 py-8 text-center">
        <LayoutGrid className="size-5 text-muted-foreground" />
        <p className="mt-2 text-[14px] font-semibold text-foreground">{empty ? "Your Home is empty" : "Add a widget"}</p>
        <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-muted-foreground">
          {empty ? "Pick a template or add widgets one at a time." : names.join(" · ")}
        </p>
        <button type="button" className={cn(toolbarGhost, "mt-4")} onClick={onBrowse}>
          Browse widgets
        </button>
      </div>
    </div>
  );
}

/* ---------- Edit mode pieces ---------- */

function EditBar({
  count,
  scopes,
  scope,
  onScope,
  onReset,
  onCancel,
  onDone,
}: {
  count: number;
  scopes: HomeLayoutScope[];
  scope: HomeLayoutScope;
  onScope: (scope: HomeLayoutScope) => void;
  onReset: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#1a1a1a] px-5 py-3 text-white">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Editing Home</p>
        <p className="truncate text-[12px] text-white/65">
          {count} widget{count === 1 ? "" : "s"} · drag, resize, or remove. Changes save when you press Done.
        </p>
      </div>
      {scopes.length > 1 ? (
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-white/65">Save for</span>
          <div className="inline-flex rounded-lg bg-white/10 p-0.5">
            {scopes.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={scope === item}
                onClick={() => onScope(item)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[12px] font-medium",
                  scope === item ? "bg-white text-foreground" : "text-white/80 hover:text-white",
                )}
              >
                {HOME_LAYOUT_SCOPE_LABELS[item]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <button type="button" className={darkGhost} onClick={onReset}>
          Reset
        </button>
        <button type="button" className={darkGhost} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="inline-flex h-8 items-center rounded-lg bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary/90"
          onClick={onDone}
        >
          Done
        </button>
      </div>
    </div>
  );
}

const darkGhost =
  "inline-flex h-8 items-center rounded-lg bg-white/10 px-3 text-[13px] font-medium text-white hover:bg-white/20";

function TemplateRow({ active, onChoose }: { active: HomeTemplateId | null; onChoose: (id: HomeTemplateId) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Start from a template</span>
      {HOME_TEMPLATES.map((template) => (
        <button
          key={template.id}
          type="button"
          title={template.description}
          aria-pressed={active === template.id}
          onClick={() => onChoose(template.id)}
          className={cn(
            "inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium",
            active === template.id
              ? "bg-foreground text-white"
              : "border border-black/10 bg-white text-foreground hover:bg-muted",
          )}
        >
          {template.label}
        </button>
      ))}
    </div>
  );
}

function EditGrid({ layout, onChange }: { layout: HomeLayout; onChange: (next: HomeLayout) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(event: DragEndEvent) {
    const overId = event.over?.id;
    if (!overId || event.active.id === overId) return;
    onChange(reorderHomeWidgets(layout, String(event.active.id), String(overId)));
  }

  if (layout.widgets.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-black/15 px-6 py-14 text-center">
        <LayoutGrid className="mx-auto size-5 text-muted-foreground" />
        <p className="mt-2 text-[14px] font-semibold text-foreground">Nothing on Home yet</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Pick a template above or add widgets from the library.</p>
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={layout.widgets.map((widget) => widget.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
          {layout.widgets.map((placement, index) => (
            <EditCard
              key={placement.id}
              placement={placement}
              first={index === 0}
              last={index === layout.widgets.length - 1}
              onResize={(size) => onChange(resizeHomeWidget(layout, placement.id, size))}
              onMove={(delta) => onChange(moveHomeWidget(layout, placement.id, delta))}
              onRemove={() => onChange(removeHomeWidget(layout, placement.id))}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function EditCard({
  placement,
  first,
  last,
  onResize,
  onMove,
  onRemove,
}: {
  placement: HomeWidgetPlacement;
  first: boolean;
  last: boolean;
  onResize: (size: HomeWidgetSize) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const definition = homeWidget(placement.id);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: placement.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "min-w-0 rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08)]",
        homeWidgetSizeClass(placement.size),
        isDragging && "z-20 opacity-80 shadow-lg",
      )}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="inline-flex size-7 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
          aria-label={`Move ${definition.label}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>
        <p className="min-w-[8rem] flex-1 truncate text-[14px] font-semibold text-foreground">{definition.label}</p>
        <div className="flex items-center gap-1.5 pl-9 sm:pl-0">
          <div className="inline-flex rounded-lg bg-muted p-0.5" role="group" aria-label={`${definition.label} size`}>
            {HOME_WIDGET_SIZES.map((size) => {
              const allowed = definition.sizes.includes(size);
              if (!allowed) return null;
              return (
                <button
                  key={size}
                  type="button"
                  aria-pressed={placement.size === size}
                  onClick={() => onResize(size)}
                  className={cn(
                    "size-6 rounded-md text-[11px] font-semibold",
                    placement.size === size ? "bg-foreground text-white" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {size}
                </button>
              );
            })}
          </div>
          <button type="button" className={editIcon} aria-label="Move earlier" disabled={first} onClick={() => onMove(-1)}>
            <ChevronLeft className="size-3.5" />
          </button>
          <button type="button" className={editIcon} aria-label="Move later" disabled={last} onClick={() => onMove(1)}>
            <ChevronRight className="size-3.5" />
          </button>
          <button type="button" className={cn(editIcon, "text-primary")} aria-label={`Remove ${definition.label}`} onClick={onRemove}>
            <X className="size-3.5" />
          </button>
        </div>
      </div>
      <div className="flex gap-3 border-t border-black/5 px-4 py-4">
        <CategoryGlyph category={definition.category} />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] leading-snug text-muted-foreground">{definition.description}</p>
          <div className="mt-3 space-y-1.5">
            <span className="block h-1.5 w-3/4 rounded-full bg-muted" />
            <span className="block h-1.5 w-1/2 rounded-full bg-muted" />
            <span className="block h-1.5 w-3/5 rounded-full bg-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}

const editIcon =
  "inline-flex size-7 items-center justify-center rounded-lg border border-black/10 bg-white text-foreground hover:bg-muted disabled:opacity-30";

function WidgetLibrary({
  widgets,
  added,
  onAdd,
  onRemove,
}: {
  widgets: HomeWidgetDefinition[];
  added: Set<HomeWidgetId>;
  onAdd: (id: HomeWidgetId) => void;
  onRemove: (id: HomeWidgetId) => void;
}) {
  const [filter, setFilter] = useState<HomeLibraryFilter>("all");
  const [search, setSearch] = useState("");
  const rows = filterHomeLibrary(widgets, { filter, search });
  return (
    <aside className="rounded-2xl bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.08)] xl:sticky xl:top-4">
      <div className="px-4 pt-4">
        <h2 className="flex items-baseline gap-2 text-[15px] font-semibold tracking-tight text-foreground">
          Widget library
          <span className="text-[12.5px] font-normal text-muted-foreground">{widgets.length} widgets</span>
        </h2>
        <label className="relative mt-3 block">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search widgets"
            aria-label="Search widgets"
            className="h-8 rounded-lg pl-8 text-[13px]"
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Widget categories">
          <LibraryChip active={filter === "all"} onClick={() => setFilter("all")}>
            All
          </LibraryChip>
          {HOME_WIDGET_CATEGORIES.map((category) => (
            <LibraryChip key={category} active={filter === category} onClick={() => setFilter(category)}>
              {HOME_WIDGET_CATEGORY_LABELS[category]}
            </LibraryChip>
          ))}
        </div>
      </div>
      <ul className="mt-3 max-h-[70vh] divide-y divide-black/5 overflow-y-auto border-t border-black/5">
        {rows.length === 0 ? (
          <li className="px-4 py-8 text-center text-[13px] text-muted-foreground">No widgets match.</li>
        ) : (
          rows.map((widget) => {
            const isAdded = added.has(widget.id);
            return (
              <li key={widget.id} className="flex gap-3 px-4 py-3">
                <CategoryGlyph category={widget.category} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] font-semibold text-foreground">
                    {widget.label}
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.1em]",
                        widget.ready ? "bg-[#e4f3e8] text-[#1c6b3c]" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {widget.ready ? "DATA READY" : "TO BUILD"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{widget.description}</p>
                  <p className="mt-1 text-[11.5px] text-muted-foreground/80">
                    Sizes {widget.sizes.join(" / ")} · {widget.source}
                  </p>
                </div>
                {isAdded ? (
                  <button
                    type="button"
                    onClick={() => onRemove(widget.id)}
                    title="Remove from Home"
                    className="inline-flex h-7 shrink-0 items-center gap-1 self-start rounded-lg px-2 text-[12.5px] font-medium text-[#1c6b3c] hover:bg-muted"
                  >
                    <Check className="size-3.5" />
                    Added
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAdd(widget.id)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 self-start rounded-lg border border-black/10 bg-white px-2.5 text-[12.5px] font-medium text-foreground hover:bg-muted"
                  >
                    <Plus className="size-3.5" />
                    Add
                  </button>
                )}
              </li>
            );
          })
        )}
      </ul>
    </aside>
  );
}

function LibraryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center rounded-lg px-2.5 text-[12.5px] font-medium",
        active ? "bg-foreground text-white" : "border border-black/10 bg-white text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
