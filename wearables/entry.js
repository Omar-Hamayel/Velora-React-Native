import { registerRootComponent } from "expo";
const Root =
  process.env.EXPO_PUBLIC_WEARABLE_PREVIEW === "1"
    ? require("./Dashboard").default
    : require("../App").default;
registerRootComponent(Root);
