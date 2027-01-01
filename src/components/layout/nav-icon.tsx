"use client";

import * as React from "react";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  CheckSquare,
  FileText,
  Globe,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  PenTool,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { NavIconKey } from "@/config/navigation";

const ICON_MAP: Record<NavIconKey, LucideIcon> = {
  overview: LayoutDashboard,
  brand_passport: Sparkles,
  website: Globe,
  content_studio: PenTool,
  compliance: ShieldCheck,
  leads: Users,
  conversations: MessageSquare,
  appointments: Calendar,
  tasks: CheckSquare,
  analytics: BarChart3,
  campaigns: Megaphone,
  reports: FileText,
  automation: Workflow,
  notifications: Bell,
  settings: Settings,
  help: HelpCircle,
  organizations: Building2,
  professionals: UserCheck,
  credential_reviews: Award,
  content_reviews: FileText,
  policies: ShieldCheck,
  entitlements: SlidersHorizontal,
  operations: Activity,
  audit: ScrollText,
};

export function NavIcon({
  name,
  className,
}: {
  name: NavIconKey;
  className?: string;
}) {
  const Icon = ICON_MAP[name];
  return <Icon className={className} aria-hidden="true" />;
}

