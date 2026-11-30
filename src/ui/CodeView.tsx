import type { CodeDisplay } from '../quiz/types';
import { BlockScript } from './BlockScript';
import { codeLines } from './codeText';
import { LegoScript } from './LegoScript';
import { StepList } from './StepList';

export type CodeViewProps = { code: CodeDisplay };

/**
 * Shows code in its block style. Screen readers get only the text version. The panel can scroll
 * sideways, so it can have keyboard focus. Code is always left to right.
 */
export function CodeView({ code }: CodeViewProps) {
  const { style, scripts } = code;
  return (
    <div class={`code code-${style}`} dir="ltr" role="group" aria-label="Code" tabIndex={0}>
      <div class="code-visual" aria-hidden="true">
        {scripts.map((script, i) => {
          if (style === 'lego') return <LegoScript key={i} nodes={script} index={i} />;
          if (style === 'steps') return <StepList key={i} nodes={script} />;
          return <BlockScript key={i} nodes={script} style={style} />;
        })}
      </div>
      <div class="code-text visually-hidden">
        {codeLines(code).map((line, i) => <p key={i}>{line}</p>)}
      </div>
    </div>
  );
}
