import { Award, Baby, BookOpen, Bus, FlaskConical, GraduationCap, Leaf, Library, Medal, Monitor, ShieldCheck, Trophy, Sparkles } from "lucide-react";

const MAP = { Award, Baby, BookOpen, Bus, FlaskConical, GraduationCap, Leaf, Library, Medal, Monitor, ShieldCheck, Trophy };
export function BlockIcon({ name, className }: { name?: string; className?: string }) {
  const I = (name && MAP[name as keyof typeof MAP]) || Sparkles;
  return <I className={className} aria-hidden />;
}
export const ICON_NAMES = Object.keys(MAP);
