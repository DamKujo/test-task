// The WB API layer: WB's names (`nm_id`, `card`, basket maps) stay inside this folder.
export { fetchProductCard, fetchUpstreams, ProductNotFoundError } from './client';
export type { ProductCard } from './card';
export { findPhotoHost, type Upstreams } from './upstreams';
export { photoUrl, type PhotoSize } from './urls';
