/** The video ID in a link to the site, or the ID by itself */
export const videoIdIn = (text: string) =>
  /(?:^|[?&]v=|youtu\.be\/|\/(?:shorts|live|embed)\/)([\w-]{11})(?=$|[?&#/])/.exec(
    text.trim(),
  )?.[1];
