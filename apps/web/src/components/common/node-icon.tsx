import {
  AudioLines,
  Bell,
  Bot,
  Box,
  Braces,
  Code,
  File,
  FileText,
  Film,
  Flag,
  GitFork,
  Globe,
  Image,
  Languages,
  Link,
  ListCollapse,
  type LucideIcon,
  Mail,
  PenLine,
  Play,
  Repeat,
  Save,
  Sparkles,
  Split,
  Subtitles,
  TableProperties,
  Tags,
  Terminal,
  Type,
  Wrench,
} from "lucide-react";
import { memo } from "react";

/**
 * Icons by lucide name (`NodeDefinitionMeta.icon`). A curated map keeps the bundle small (loading
 * every lucide icon costs ~1,900 chunks); unknown names fall back to a box. Add names here when a
 * node pack needs them.
 */
const ICONS: Record<string, LucideIcon> = {
  "audio-lines": AudioLines,
  bell: Bell,
  bot: Bot,
  box: Box,
  braces: Braces,
  code: Code,
  file: File,
  "file-text": FileText,
  film: Film,
  flag: Flag,
  "git-fork": GitFork,
  globe: Globe,
  image: Image,
  languages: Languages,
  link: Link,
  "list-collapse": ListCollapse,
  mail: Mail,
  "pen-line": PenLine,
  play: Play,
  repeat: Repeat,
  save: Save,
  sparkles: Sparkles,
  split: Split,
  subtitles: Subtitles,
  "table-properties": TableProperties,
  tags: Tags,
  terminal: Terminal,
  type: Type,
  wrench: Wrench,
};

export const NodeIcon = memo(function NodeIcon({
  name,
  className,
}: {
  name?: string | undefined;
  className?: string;
}) {
  const Icon = (name && ICONS[name]) || Box;
  return <Icon className={className} aria-hidden />;
});

export const hasNodeIcon = (name: string) => name in ICONS;
