import { useState } from 'preact/hooks';
import type { Picture } from '../quiz/types';
import { Icon } from './icons';
import { plainText } from './plainText';

/** A picture from the site's images folder. If it cannot load, its description is shown. */
export function QuestionPicture({ picture }: { picture: Picture }) {
  const [failedFile, setFailedFile] = useState<string>();
  if (failedFile === picture.file) {
    return (
      <div class="picture-missing">
        <p class="row"><Icon name="alert" /><strong>This picture could not be loaded.</strong></p>
        <p>Picture description:</p>
        <p dir="auto">{plainText(picture.alt)}</p>
      </div>
    );
  }
  // The address is relative, so it also works when the site is in a subfolder.
  return (
    <img
      class="picture"
      src={`images/${picture.file}`}
      alt={picture.alt}
      onError={() => setFailedFile(picture.file)}
    />
  );
}
