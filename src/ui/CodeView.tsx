import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CodeDisplay } from '../quiz/types';
import { BlockScript } from './BlockScript';
import { codeLines } from './codeText';
import { LegoScript } from './LegoScript';
import { PythonView } from './PythonView';
import { StepList } from './StepList';

export type CodeViewProps = { code: CodeDisplay };

/**
 * Shows code in its block style. Screen readers get only the text version. The panel can scroll
 * sideways, so it can have keyboard focus, but only while it really overflows: a panel that fits
 * needs no tab stop. Code is always left to right.
 */
export function CodeView({ code }: CodeViewProps) {
  const { style, scripts } = code;
  const panel = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ overflows: false, moreRight: false, scrolled: false });

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const measure = () => {
      const overflows = el.scrollWidth > el.clientWidth + 1;
      const moreRight = overflows && el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
      const scrolled = el.scrollLeft > 4;
      setScroll((now) =>
        now.overflows === overflows && now.moreRight === moreRight && now.scrolled === scrolled
          ? now
          : { overflows, moreRight, scrolled });
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [code]);

  const classes = `code code-${style}${scroll.moreRight ? ' can-scroll' : ''}${scroll.scrolled ? ' scrolled' : ''}`;
  return (
    <div
      ref={panel}
      class={classes}
      dir="ltr"
      role="group"
      aria-label={scroll.overflows ? 'Code, scroll sideways' : 'Code'}
      tabIndex={scroll.overflows ? 0 : undefined}
    >
      <div class="code-visual" aria-hidden="true">
        {scripts.map((script, i) => {
          if (style === 'lego') return <LegoScript key={i} nodes={script} index={i} />;
          if (style === 'steps') return <StepList key={i} nodes={script} />;
          if (style === 'python') return <PythonView key={i} nodes={script} />;
          return <BlockScript key={i} nodes={script} style={style} />;
        })}
      </div>
      <div class="code-text visually-hidden">
        {codeLines(code).map((line, i) => <p key={i}>{line}</p>)}
      </div>
    </div>
  );
}
