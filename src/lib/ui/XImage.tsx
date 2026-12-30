import type { ComponentProps } from 'react';
import { usePicture } from './use-picture';

// A picture of X in an opened post, or its small copy when X no longer has it.
export function XImage({ url, ...rest }: { url: string } & Omit<ComponentProps<'img'>, 'src' | 'onError'>) {
  const { src, onError } = usePicture([url], url);
  return <img src={src ?? url} loading="lazy" onError={onError} {...rest} />;
}
