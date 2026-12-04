// The production icon, as GitHub shows the Poseidon app, whatever this build's channel.
import appIconUrl from "../../../../assets/prod/poseidon-black-web-apple-touch-180.png";

export function PoseidonAppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
