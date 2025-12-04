export function calculateReadingTime(content: string): string {
  // Average reading speed is 200-250 words per minute
  // Using 200 for a comfortable reading pace
  const wordsPerMinute = 200;
  
  // Remove markdown syntax for more accurate word count
  const cleanContent = content
    .replace(/```[\s\S]*?```/g, '') // Remove code blocks
    .replace(/`[^`]*`/g, '') // Remove inline code
    .replace(/#{1,6}\s/g, '') // Remove heading markers
    .replace(/[*_~`]/g, '') // Remove markdown formatting
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Replace links with just text
    .replace(/!\[([^\]]*)\]\([^\)]+\)/g, '') // Remove images
    .trim();
  
  // Count words (split by whitespace)
  const wordCount = cleanContent.split(/\s+/).filter(word => word.length > 0).length;
  
  // Calculate reading time in minutes
  const minutes = Math.ceil(wordCount / wordsPerMinute);
  
  // Format output
  if (minutes === 1) {
    return '1 min read';
  }
  
  return `${minutes} min read`;
}
