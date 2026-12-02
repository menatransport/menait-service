'use client';

import { useId, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FIELD, FIELD_SM } from './ui';

export type PettyOption = { value: string; label: string; group?: string };

/**
 * dropdown ของ shadcn (Popover + Command) แทน <select> ของเบราว์เซอร์ — แบบเดียวกับ DropdownSearch ของฟอร์ม Advance
 * ตัวเลือกมากกว่า 7 ข้อมีช่องค้น · group = หัวกลุ่ม (แทน optgroup) · เลือกข้อว่าง ("") ได้ถ้าส่ง placeholder ตัวเลือกไว้ใน options
 */
export function PettySelect({ value, onChange, options, placeholder = 'เลือก', id, disabled, title, size = 'md', className = '', ...aria }: {
  value: string;
  onChange: (value: string) => void;
  options: PettyOption[];
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  title?: string;
  size?: 'md' | 'sm';
  className?: string;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const current = options.find(o => o.value === value);
  const groups = [...new Set(options.map(o => o.group ?? ''))];
  const searchable = options.length > 7;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button id={id} type="button" role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-controls={listId}
          aria-label={aria['aria-label']} disabled={disabled} title={title}
          className={`${size === 'sm' ? `${FIELD_SM} h-10 w-full` : FIELD} flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed ${className}`}>
          <span className={`truncate ${current && current.value !== '' ? 'text-ink-900' : 'text-gray-400'}`}>{current?.label ?? placeholder}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" onWheel={e => e.stopPropagation()}
        className="w-[var(--radix-popover-trigger-width)] min-w-56 rounded-xl border-gray-200 p-0 shadow-xl">
        <Command>
          {searchable && <CommandInput placeholder="ค้นหา..." className="text-sm" />}
          <CommandList id={listId} className="max-h-72">
            <CommandEmpty className="py-6 text-center text-sm text-gray-500">ไม่พบรายการ</CommandEmpty>
            {groups.map(g => (
              <CommandGroup key={g || '_'} heading={g || undefined}>
                {options.filter(o => (o.group ?? '') === g).map(o => (
                  <CommandItem key={o.value || '_empty'} value={`${o.label} ${o.value}`}
                    onSelect={() => { onChange(o.value); setOpen(false); }}
                    className="cursor-pointer gap-2">
                    <Check className={`h-4 w-4 shrink-0 text-brand-600 ${o.value === value ? 'opacity-100' : 'opacity-0'}`} aria-hidden />
                    <span className={`min-w-0 flex-1 truncate ${o.value === '' ? 'text-ink-500' : 'text-ink-900'}`}>{o.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
