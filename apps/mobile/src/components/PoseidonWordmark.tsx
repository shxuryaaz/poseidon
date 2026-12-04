import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function PoseidonWordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 80 / 81;
  return (
    <Svg
      accessibilityLabel="Poseidon"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="25 23 80 81"
    >
      <ThemedPath
        d="M28 101 L28 37 C28 30 32 26 40 26 L72 26 C91 26 102 36 102 51 C102 70 84 81 62 81 L57 81 C63 75 72 69 77 63 C82 57 80 51 74 50 C66 48 60 54 54 61 L47 69 L47 87 Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
}
