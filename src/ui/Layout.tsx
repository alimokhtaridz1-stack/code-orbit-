import type { ComponentChildren } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { Icon, Planet, type IconName } from './icons';
import './theme.css';

/** A link (`href`), a button (`onSelect`), or an item that is turned off. A turned-off menu item may carry a short hint. */
export type NavItem = { id: string; label: string; current?: boolean } & (
  | { href: string; onSelect?: undefined; disabled?: false }
  | { onSelect: () => void; href?: undefined; disabled?: false }
  | { disabled: true; href?: string; onSelect?: () => void; hint?: string }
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
  homeHref?: string; // where the MyLogiBoard name at the top goes; the teacher home in the teacher area, the site root otherwise
  backLink?: { href: string; label: string }; // a way back, shown above the title on plain pages
  extra?: ComponentChildren; // a small item at the end of the header, such as the course or the timer
  children?: ComponentChildren;
};

function NavEntry({ item, icon, class: name }: { item: NavItem; icon?: IconName; class: string }) {
  const hintId = useId();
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
  // A turned-off menu item stays reachable by keyboard and says why, instead of being a dead button.
  if (item.disabled && icon) {
    const hint = 'hint' in item ? item.hint : undefined;
    return (
      <span class="nav-entry-wrap">
        <button
          type="button" class={name} aria-current={current} aria-disabled="true"
          {...(hint ? { 'aria-describedby': hintId } : {})} onClick={() => undefined}
        >
          {inside}
        </button>
        {hint && <span id={hintId} class="menu-hint">{hint}</span>}
      </span>
    );
  }
  return (
    <button type="button" class={name} aria-current={current} disabled={item.disabled} onClick={() => item.onSelect?.()}>
      {inside}
    </button>
  );
}

const Brand = ({ href }: { href: string }) => <a class="brand" href={href}><Planet /><span>{APP_NAME}</span></a>;

/** The frame around every page. It always shows the app name. */
export function Layout({ area, user, menu = [], tabs = [], title, homeHref, backLink, extra, children }: LayoutProps) {
  const [collapsed, collapse] = useState(false);
  const brand = <Brand href={homeHref ?? (area === 'teacher' ? '#home' : './')} />;
  const main = useRef<HTMLElement>(null);
  // Moves focus without changing the address, because pages may use the part after #.
  const skip = (e: Event) => {
    e.preventDefault();
    main.current?.focus();
  };
  const skipLink = <a class="skip-link" href="#content" onClick={skip}>Skip to content</a>;

  if (area === 'plain') {
    return (
      <div class="layout page plain">
        {skipLink}
        <header class="plain-head">
          {brand}
          {(user || extra) && (
            <div class="row">
              {user && <span class="soft" dir="auto">{user.name}</span>}
              {extra}
            </div>
          )}
        </header>
        <main class="content" id="content" tabIndex={-1} ref={main}>
          {backLink && <p class="back-link"><a href={backLink.href}>{backLink.label}</a></p>}
          <h1 dir="auto" tabIndex={-1}>{title}</h1>
          {children}
        </main>
      </div>
    );
  }

  const icon = menu.find((item) => item.current)?.icon;
  return (
    <div class={`layout with-menu ${area}`}>
      {skipLink}
      <div class="side">
        {brand}
        {user && (
          <div class="profile">
            <Planet background={area === 'teacher' ? '#e1d9ff' : '#d6f1ff'} />
            <span class="profile-name" dir="auto">{user.name}</span>
            {user.detail && <span class="profile-detail" dir="auto">{user.detail}</span>}
          </div>
        )}
        {area === 'teacher' && <button type="button" class="teacher-nav-toggle" aria-expanded={!collapsed} aria-controls="teacher-navigation" onClick={()=>collapse(!collapsed)}>{collapsed?'Show menu':'Hide menu'}</button>}
        <nav id={area==='teacher'?'teacher-navigation':undefined} class={collapsed?'collapsed':''} aria-label={area === 'teacher' ? 'Teacher menu' : 'Student menu'}>
          {menu.map((item) => <NavEntry key={item.id} item={item} icon={item.icon} class="side-link" />)}
        </nav>
      </div>
      <div class="page">
        <header class="page-head">
          <div class="row between">
            <div class="page-title">{icon && <Icon name={icon} />}<h1 dir="auto" tabIndex={-1}>{title}</h1></div>
            {extra}
          </div>
          {area === 'teacher' && tabs.length > 0 && (
            <nav class="tabs" aria-label="Page tabs">
              {tabs.map((item) => <NavEntry key={item.id} item={item} class="tab" />)}
            </nav>
          )}
        </header>
        <main class="content" id="content" tabIndex={-1} ref={main}>{children}</main>
      </div>
    </div>
  );
}
