/** お知らせに付ける画像。文面のあとに URL を並べ、大きさと説明を imeta タグ（NIP-92）で添える */
export interface PostImage {
  /** 企画のページ（siteUrl）からの場所 */
  file: string;
  dim: string;
  alt: string;
}
export function withImages(siteUrl: string, content: string, images: PostImage[]): { content: string; tags: string[][] } {
  const url = (i: PostImage) => siteUrl + i.file;
  return {
    content: [content, ...images.map(url)].join('\n'),
    tags: images.map((i) => ['imeta', `url ${url(i)}`, 'm image/jpeg', `dim ${i.dim}`, `alt ${i.alt}`]),
  };
}
