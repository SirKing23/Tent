import type { ImageSourcePropType } from "react-native";

import type { Property } from "../types";

const DEFAULT_PROPERTY_COVERS = [
  require("../../../../assets/images/default_house_image/arthur-baudry-4vioYQ9Nn9Y-unsplash.jpg"),
  require("../../../../assets/images/default_house_image/clay-banks-kiv1ggvkgQk-unsplash.jpg"),
  require("../../../../assets/images/default_house_image/frames-for-your-heart-mR1CIDduGLc-unsplash.jpg"),
  require("../../../../assets/images/default_house_image/lycs-architecture-kUdbEEMcRwE-unsplash.jpg"),
  require("../../../../assets/images/default_house_image/zac-gudakov-5QLCohwVndQ-unsplash.jpg"),
  require("../../../../assets/images/default_house_image/zac-gudakov-UPbYh3A5cdg-unsplash.jpg"),
] as const;

export function getPropertyCoverSource(
  property: Property | null | undefined,
  resolveStoredPhoto: (photo: string) => string | null,
): ImageSourcePropType {
  const photo = property?.photos?.[0];
  if (photo) {
    return { uri: resolveStoredPhoto(photo) ?? photo };
  }

  const fallbackIndex = property?.id
    ? [...property.id].reduce((total, character) => total + character.charCodeAt(0), 0) %
      DEFAULT_PROPERTY_COVERS.length
    : 0;

  return DEFAULT_PROPERTY_COVERS[fallbackIndex];
}
