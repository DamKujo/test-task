// The WB API layer: WB's names (`nm_id`, `card`, basket maps) stay inside this folder.
export { fetchBytes, fetchProductData, fetchUpstreams, ProductNotFoundError } from './client';
export type { ProductData } from './card';
export { findPhotoHost, type Upstreams } from './upstreams';
export { photoUrl, type PhotoSize } from './urls';
