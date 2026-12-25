// A picture shown whole in a fixed box, or a plain tile when it cannot be shown. The box keeps its size.
import { useCallback, useState } from 'react';
import { Icon } from './Icon';

function FallbackTile() {
  return (
    <span className="picture__fallback">
      <Icon name="picture" />
      Photo
    </span>
  );
}

/** A stored picture. Without a `url` it is still on the way; with `isUnavailable` it will not come. */
export function PictureFrame({ url, isUnavailable }: { url: string | null; isUnavailable?: boolean }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  if (isUnavailable || (url !== null && url === brokenUrl)) return <FallbackTile />;
  if (url === null) return null;
  return <img className="picture__image" src={url} alt="" onError={() => setBrokenUrl(url)} />;
}

/** A picture that has been chosen and is still only on this device. */
export function ChosenPicture({ file }: { file: File }) {
  const [isBroken, setIsBroken] = useState(false);
  const show = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      const url = URL.createObjectURL(file);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );
  if (isBroken) return <FallbackTile />;
  return <img ref={show} className="picture__image" alt="" onError={() => setIsBroken(true)} />;
}
