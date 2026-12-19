import type { SparkKind } from "@/lib/story";

/** Ready-made sparks on the home screen, each with its own picture. */
export const STORY_IDEAS = [
  { id: 'moon', title: "The Moon's Lost Button", tag: 'Gentle · 5 min', kind: 'character' as SparkKind, spark: 'The Moon, who lost a shiny button from her nightgown', image: require('@/assets/images/art/idea-moon.jpg') },
  { id: 'dragon', title: 'The Dragon Who Couldn’t Sleep', tag: 'Cozy · 5 min', kind: 'character' as SparkKind, spark: 'A baby dragon who can’t fall asleep', image: require('@/assets/images/art/idea-dragon.jpg') },
  { id: 'treehouse', title: 'The Treehouse Library', tag: 'Magic · 5 min', kind: 'place' as SparkKind, spark: 'A glowing library in a treehouse that only opens at night', image: require('@/assets/images/art/idea-treehouse.jpg') },
  { id: 'kitten', title: 'Cloud Kitten', tag: 'Dreamy · 5 min', kind: 'character' as SparkKind, spark: 'A fluffy kitten who lives on a pink cloud', image: require('@/assets/images/art/idea-kitten.jpg') },
];
