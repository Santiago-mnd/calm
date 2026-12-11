export interface Poster {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

export interface PosterSet {
  readonly landscape: Poster;
  readonly portrait: Poster;
  readonly social: Poster;
}

export const actIIPosters: PosterSet = {
  landscape: { src: '/posters/act-ii-landscape.webp', width: 1920, height: 1200 },
  portrait: { src: '/posters/act-ii-portrait.webp', width: 780, height: 1688 },
  social: { src: '/posters/act-ii-social.jpg', width: 1200, height: 630 },
};
