"use client";

import { X, Plus, Tag } from "lucide-react";
import { useTenantCatalog } from "@/lib/use-tenant-catalog";

interface MultiServiceSelectProps {
  selectedServices: string[];
  onChange: (services: string[]) => void;
  label?: string;
  required?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export function MultiServiceSelect({
  selectedServices,
  onChange,
  label = "Interested Services",
  required = false,
  placeholder = "+ Add service interest...",
  className = "",
  disabled = false,
}: MultiServiceSelectProps) {
  const { grouped } = useTenantCatalog();

  function handleAdd(service: string) {
    const trimmed = service.trim();
    if (!trimmed) return;
    if (!selectedServices.includes(trimmed)) {
      onChange([...selectedServices, trimmed]);
    }
  }

  function handleRemove(serviceToRemove: string) {
    onChange(selectedServices.filter((s) => s !== serviceToRemove));
  }

  const availableGroups = grouped
    .map((g) => ({
      groupLabel: g.groupLabel,
      items: g.items.filter((i) => !selectedServices.includes(i.name)),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-[var(--text-secondary)] block">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          <span className="text-[10px] text-[var(--text-muted)]">
            {selectedServices.length}{" "}
            {selectedServices.length === 1 ? "service" : "services"} selected
          </span>
        </div>
      )}

      {/* Selected Services Tags */}
      <div className="flex flex-wrap gap-1.5 min-h-[34px] p-2 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg">
        {selectedServices.map((service) => (
          <span
            key={service}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-100/80 text-emerald-900 border border-emerald-300 shadow-2xs group animate-in fade-in zoom-in-95 duration-100"
          >
            <Tag className="w-3 h-3 text-emerald-700 shrink-0" />
            <span>{service}</span>
            {!disabled && (
              <button
                type="button"
                onClick={() => handleRemove(service)}
                className="text-emerald-700 hover:text-rose-600 hover:bg-rose-50 rounded p-0.5 transition"
                title={`Remove ${service}`}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </span>
        ))}

        {selectedServices.length === 0 && (
          <span className="text-xs text-[var(--text-muted)] italic flex items-center py-0.5">
            No services selected yet. Add from the dropdown below.
          </span>
        )}
      </div>

      {/* Controls: Dropdown + Quick Add */}
      {!disabled && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center gap-2">
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  handleAdd(e.target.value);
                }
              }}
              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-secondary)] cursor-pointer shadow-2xs"
            >
              <option value="">{placeholder}</option>
              {availableGroups.map((group) => (
                <optgroup key={group.groupLabel} label={group.groupLabel}>
                  {group.items.map((opt) => (
                    <option key={opt.id} value={opt.name}>
                      + {opt.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Quick Click Suggestions */}
          {availableGroups.flatMap((g) => g.items).length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[10px] text-[var(--text-muted)] mr-1">Suggestions:</span>
              {availableGroups
                .flatMap((g) => g.items)
                .slice(0, 5)
                .map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleAdd(s.name)}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-surface-1)] hover:bg-emerald-50 text-[var(--text-secondary)] hover:text-[var(--accent-hover)] border border-[var(--border-hairline)] hover:border-emerald-200 transition flex items-center gap-1 font-medium shadow-2xs"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    {s.name}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
