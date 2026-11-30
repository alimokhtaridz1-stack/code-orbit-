import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { APP_NAME, NOTICE } from '../config';
import { Icon, Planet, type IconName } from './icons';
import './theme.css';

/** A link (`href`), a button (`onSelect`), or an item that is turned off. */
export type NavItem = { id: string; label: string; current?: boolean } & (
  | { href: string; onSelect?: undefined; disabled?: false }
  | { onSelect: () => void; href?: undefined; disabled?: false }
  | { disabled: true; href?: string; onSelect?: () => void }
);
export type MenuItem = NavItem & { icon: IconName };
export type TabItem = NavItem;
export type LayoutUser = { name: string; detail?: string };
export type LayoutProps = {
  area: 'student' | 'teacher' | 'plain';
  user?: LayoutUser;
  menu?: MenuItem[]; // not shown in the plain area
  tabs?: TabItem[]; // teacher area only
  title: string; // the only h1 on the page
  extra?: ComponentChildren; // a small item at the end of the header, such as the course or the timer
  children?: ComponentChildren;
};

function NavEntry({ item, icon, class: name }: { item: NavItem; icon?: IconName; class: string }) {
  const inside = (
    <>
      {icon && <Icon name={icon} />}
      <span dir="auto">{item.label}</span>
      {icon && item.disabled && <Icon name="lock" class="lock" />}
    </>
  );
  const current = item.current ? ('page' as const) : undefined;
  if (!item.disabled && item.href !== undefined) {
    return <a class={name} href={item.href} aria-current={current}>{inside}</a>;
  }
  return (
    <button type="button" class={name} aria-current={current} disabled={item.disabled} onClick={() => item.onSelect?.()}>
      {inside}
    </button>
  );
}

const Brand = () => <div class="brand"><Planet /><span>{APP_NAME}</span></div>;

/** The frame around every page. It always shows the app name and the notice. */
export function Layout({ area, user, menu = [], tabs = [], title, extra, children }: LayoutProps) {
  const main = useRef<HTMLElement>(null);
  // Moves focus without changing the address, because pages may use the part after #.
  const skip = (e: Event) => {
    e.preventDefault();
    main.current?.focus();
  };
  const skipLink = <a class="skip-link" href="#content" onClick={skip}>Skip to content</a>;
  const notice = <footer class="notice"><p>{NOTICE}</p></footer>;

  if (area === 'plain') {
    return (
      <div class="layout page plain">
        {skipLink}
        <header class="plain-head">
          <Brand />
          {(user || extra) && (
            <div class="row">
              {user && <span class="soft" dir="auto">{user.name}</span>}
              {extra}
            </div>
          )}
        </header>
        <main class="content" id="content" tabIndex={-1} ref={main}>
          <h1 dir="auto">{title}</h1>
          {children}
        </main>
        {notice}
      </div>
    );
  }

  const icon = menu.find((item) => item.current)?.icon;
  return (
    <div class="layout with-menu">
      {skipLink}
      <div class="side">
        <Brand />
        {user && (
          <div class="profile">
            <Planet background={area === 'teacher' ? '#e1d9ff' : '#d6f1ff'} />
            <span class="profile-name" dir="auto">{user.name}</span>
            {user.detail && <span class="profile-detail" dir="auto">{user.detail}</span>}
          </div>
        )}
        <nav aria-label={area === 'teacher' ? 'Teacher menu' : 'Student menu'}>
          {menu.map((item) => <NavEntry key={item.id} item={item} icon={item.icon} class="side-link" />)}
        </nav>
      </div>
      <div class="page">
        <header class="page-head">
          <div class="row between">
            <div class="page-title">{icon && <Icon name={icon} />}<h1 dir="auto">{title}</h1></div>
            {extra}
          </div>
          {area === 'teacher' && tabs.length > 0 && (
            <nav class="tabs" aria-label="Page tabs">
              {tabs.map((item) => <NavEntry key={item.id} item={item} class="tab" />)}
            </nav>
          )}
        </header>
        <main class="content" id="content" tabIndex={-1} ref={main}>{children}</main>
        {notice}
      </div>
    </div>
  );
}
