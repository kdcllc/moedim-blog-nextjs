
export interface PostMetadata {
  title: string;
  date: string;
  subtitle: string;
  description: string;
  tag: string;
  tags: string[];
  author: string;
  slug: string;
  coverImage?: string;
  readingTime?: string;
  series?: string;
}

export interface TagData {
  tag: string;
  slug: string;
  count: number;
}
