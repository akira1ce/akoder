import { ArrowLeft, Boxes, DatabaseBackup, Info, Palette, Plug, ScrollText, Server, UserRound } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { Button } from '@render/components/button.tsx';
import { TitleBar } from '@render/components/title-bar.tsx';

export function SettingsLayout() {
  return (
    <div className="grid h-dvh min-h-0 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[184px_minmax(0,1fr)] sm:grid-rows-1 lg:grid-cols-[220px_minmax(0,1fr)]">
      <TitleBar />
      <aside className="border-line bg-sidebar flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto border-b px-3 pt-[calc(var(--titlebar-height)+0.75rem)] pb-3 sm:border-r sm:border-b-0">
        <Button asChild variant="ghost" size="sm" icon={<ArrowLeft className="text-muted" />} className="w-full justify-start font-medium">
          <Link to="/" replace>
            返回工作台
          </Link>
        </Button>
        <div>
          <h1 className="px-2 text-sm font-semibold">设置</h1>
          <nav aria-label="设置分类" className="mt-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<Palette className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/appearance">外观</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<UserRound className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/profile">个人资料</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<ScrollText className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/agent">系统提示词</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<Boxes className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/skills">技能</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<Plug className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/mcp">MCP 服务器</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<Server className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/providers">模型供应商</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<DatabaseBackup className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/backup">备份与迁移</NavLink>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              icon={<Info className="text-muted" />}
              className="aria-[current=page]:bg-accent-soft mt-1 w-full justify-start text-[13px] font-medium focus-visible:-outline-offset-2"
            >
              <NavLink to="/settings/about">关于</NavLink>
            </Button>
          </nav>
        </div>
      </aside>
      <main className="min-h-0 min-w-0 overflow-y-auto px-4 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
