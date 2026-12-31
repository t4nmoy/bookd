import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import Lightbox, { ACTIVE_SLIDE_ERROR, type SlideImage, useEvents } from 'yet-another-react-lightbox';
import Captions from 'yet-another-react-lightbox/plugins/captions';
import Counter from 'yet-another-react-lightbox/plugins/counter';
import Inline from 'yet-another-react-lightbox/plugins/inline';
import Thumbnails from 'yet-another-react-lightbox/plugins/thumbnails';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import 'yet-another-react-lightbox/plugins/captions.css';
import 'yet-another-react-lightbox/plugins/counter.css';
import 'yet-another-react-lightbox/plugins/thumbnails.css';
import type { Media } from '@/lib/model';
import { pictureFiles } from './format';
import { useSavedCopies } from './SavedPictures';

const LABELS = {
  Previous: 'Previous picture',
  Next: 'Next picture',
  Lightbox: 'Pictures',
  '{index} of {total}': 'Picture {index} of {total}',
  'Show captions': 'Show the description',
  'Hide captions': 'Hide the description',
};

// The geometric mean: a wide and a tall picture then get the same share of the stage. Not taller than 3:4.
function stageRatio(pictures: Media[]): number {
  const ratios = pictures.filter((picture) => picture.width > 0 && picture.height > 0).map((picture) => picture.width / picture.height);
  if (ratios.length === 0) return 4 / 3;
  return Math.max(3 / 4, ratios.reduce((product, ratio) => product * ratio) ** (1 / ratios.length));
}

function largeSlide(picture: Media, copy: string | undefined, savedOnly: boolean): SlideImage {
  const files = copy !== undefined || savedOnly ? [] : pictureFiles(picture);
  return { src: copy ?? picture.url, alt: picture.alt, description: picture.alt, ...(files.length > 1 && { srcSet: files }) };
}

function OnPictureError({ report }: { report(): void }) {
  const { subscribe } = useEvents();
  useEffect(() => subscribe(ACTIVE_SLIDE_ERROR, report), [subscribe, report]);
  return null;
}

interface GalleryProps {
  pictures: Media[];
  // The buttons for the picture that shows.
  tools?(picture: Media): ReactNode;
  // The page gives the gallery its size and shows the description itself.
  stage?: boolean;
}

export function Gallery({ pictures, tools, stage = false }: GalleryProps) {
  const [index, setIndex] = useState(0);
  // Each opening has a number and a large view of its own: the view of the opening before can still fade out.
  const [opening, setOpening] = useState<number | null>(null);
  const openings = useRef(0);
  // The pictures that X does not have: their small copies take their place.
  const [gone, setGone] = useState<string[]>([]);
  const copies = useSavedCopies(gone);
  const inPanel = useMemo(() => pictures.map(({ url, alt }) => ({ src: copies.get(url) ?? url, alt })), [pictures, copies]);
  // X does not document the addresses of its larger files: a picture whose larger file did not come shows its saved file.
  const [savedOnly, setSavedOnly] = useState<string[]>([]);
  const inLarge = useMemo(
    () => pictures.map((picture) => largeSlide(picture, copies.get(picture.url) ?? undefined, savedOnly.includes(picture.url))),
    [pictures, copies, savedOnly],
  );
  const several = pictures.length > 1;
  const open = () => setOpening(++openings.current);
  const view = ({ index: at }: { index: number }) => setIndex(at);
  const shared = {
    // A later sync can give the post fewer pictures.
    index: Math.min(index, pictures.length - 1),
    labels: LABELS,
    // A post has four pictures at most: with 3 on each side of the shown one, the strip holds all of them.
    carousel: { finite: true, preload: 3 },
    counter: { separator: 'of' },
    render: several ? {} : { buttonPrev: () => null, buttonNext: () => null },
  };
  const { alt, url } = pictures[shared.index]!;
  const notOnX = () => setGone((before) => (before.includes(url) ? before : [...before, url]));
  const failed = () => {
    if (savedOnly.includes(url)) notOnX();
    else setSavedOnly([...savedOnly, url]);
  };
  return (
    <figure className={several ? 'gallery gallery--several' : 'gallery'} style={{ '--ratio': stageRatio(pictures) } as CSSProperties}>
      <Lightbox
        {...shared}
        // The library tells of one error for a picture, also when its next file fails too. A new gallery tells of that one.
        key={stage && savedOnly.includes(url) ? 'saved' : 'first'}
        slides={stage ? inLarge : inPanel}
        plugins={several ? [Inline, Thumbnails, Counter] : [Inline]}
        carousel={{ ...shared.carousel, padding: 0 }}
        inline={{ className: 'gallery__panel' }}
        // Not on the screen: the picture takes the clicks, and this button is the way of the keyboard and of a screen reader.
        toolbar={{
          buttons: [<button key="open" type="button" className="gallery__open" aria-label="Open the large view" onClick={open} />],
        }}
        thumbnails={{ width: 40, height: 40, border: 2, borderRadius: 6, padding: 0, gap: 5, imageFit: 'cover', vignette: false }}
        render={{ ...shared.render, controls: () => <OnPictureError report={stage ? failed : notOnX} /> }}
        on={{ view, click: open }}
      />
      {alt !== '' && !stage && <figcaption>{alt}</figcaption>}
      {tools?.(pictures[shared.index]!)}
      <Lightbox
        {...shared}
        key={opening}
        open={opening !== null}
        close={() => setOpening(null)}
        className="gallery__large"
        slides={inLarge}
        plugins={[Zoom, ...(several ? [Thumbnails, Counter] : []), ...(pictures.some((picture) => picture.alt !== '') ? [Captions] : [])]}
        captions={{ showToggle: true, hidden: true }}
        thumbnails={{ width: 84, height: 56, gap: 10, vignette: false }}
        // 2: a picture that is smaller than the window can be made larger too.
        zoom={{ maxZoomPixelRatio: 2, scrollToZoom: true }}
        controller={{ closeOnBackdropClick: true }}
        render={{ ...shared.render, controls: () => <OnPictureError report={failed} /> }}
        on={{ view }}
      />
    </figure>
  );
}
