"use client";
import { useApi } from "@/lib/api";
import { Select } from "@/components/ui";

export type Structure = {
  year: { id: string; name: string } | null;
  years: { id: string; name: string; isCurrent: boolean; startDate: string; endDate: string }[];
  subjects: { id: string; name: string; code: string }[];
  classes: {
    id: string; name: string; numericLevel: number;
    subjects: { subjectId: string; subject: { id: string; name: string; code: string } }[];
    sections: { id: string; name: string; capacity: number; classTeacherId: string | null; classTeacher: { staff: { name: string } } | null; assignments: { id: string; subjectId: string; teacherId: string; teacher: { staff: { name: string } } }[]; _count: { enrollments: number } }[];
  }[];
  teachers: { id: string; name: string; employeeId: string }[];
};

export const useStructure = (yearId?: string) => useApi<Structure>(`/api/academics${yearId ? `?academicYearId=${yearId}` : ""}`);

/** Section picker grouped by class. `only` restricts to a set of section ids (e.g. a teacher's sections). */
export function SectionSelect({ value, onChange, allowAll, only, className, placeholder = "Select section" }: { value: string; onChange: (v: string) => void; allowAll?: boolean; only?: string[]; className?: string; placeholder?: string }) {
  const { data } = useStructure();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label="Section">
      <option value="">{allowAll ? "All sections" : placeholder}</option>
      {data?.classes.map((c) => {
        const secs = c.sections.filter((s) => !only || only.includes(s.id));
        if (!secs.length) return null;
        return (
          <optgroup key={c.id} label={c.name}>
            {secs.map((s) => <option key={s.id} value={s.id}>{c.name} - {s.name}</option>)}
          </optgroup>
        );
      })}
    </Select>
  );
}

export function ClassSelect({ value, onChange, className, allowAll = true }: { value: string; onChange: (v: string) => void; className?: string; allowAll?: boolean }) {
  const { data } = useStructure();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label="Class">
      <option value="">{allowAll ? "All classes" : "Select class"}</option>
      {data?.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Select>
  );
}
