import type { JSX } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	omit,
	onCleanup,
	Show,
} from "solid-js";
import "../style/shimmer.scss";
import { buildShimmerMaskStyle } from "../main/shimmer.ts";
import {
	TLottie,
	type TLottieConfig,
	type TLottieEventPayload,
} from "../main/TLottie.ts";

export interface LottiePlayerProps
	extends Omit<TLottieConfig, "canvas">,
		Omit<JSX.HTMLAttributes<HTMLDivElement>, "onLoad" | "onError"> {
	/** Raw SVG string used as a loading/error skeleton via CSS mask-image. */
	outline?: string;
	/** When set, clicking the canvas calls `play()` — mainly useful for non-looping animations that should replay on click after completing. */
	playOnClick?: boolean;
	onLoad?: (payload: TLottieEventPayload) => void;
	onError?: (payload: TLottieEventPayload) => void;
	onComplete?: (payload: TLottieEventPayload) => void;
	lottieRefCallback?: (tlottie: TLottie | null) => void;
}

const CONFIG_KEYS = [
	"src",
	"data",
	"speed",
	"loop",
	"direction",
	"autoplay",
	"initialFrame",
	"segment",
	"fitzModifier",
	"layerColorReplacements",
	"quality",
	"pool",
	"forceRender",
	"reportFrames",
	"wasmUrl",
] as const;
const OWN_KEYS = [
	"outline",
	"playOnClick",
	"onLoad",
	"onError",
	"onComplete",
	"lottieRefCallback",
	"class",
] as const;

export function LottiePlayer(props: LottiePlayerProps): JSX.Element {
	const rest = omit(props, ...CONFIG_KEYS, ...OWN_KEYS);
	const own = props;
	// Live view over the config props; reads are tracked per key.
	const config = new Proxy(
		{} as Record<(typeof CONFIG_KEYS)[number], unknown>,
		{
			get: (_t, key) => (props as Record<PropertyKey, unknown>)[key],
		},
	) as Pick<LottiePlayerProps, (typeof CONFIG_KEYS)[number]>;
	const snapshotConfig = (): Omit<TLottieConfig, "canvas"> => {
		const out: Record<string, unknown> = {};
		for (const key of CONFIG_KEYS) {
			const value = config[key];
			if (value !== undefined) out[key] = value;
		}
		return out as Omit<TLottieConfig, "canvas">;
	};
	const [loaded, setLoaded] = createSignal(false, { ownedWrite: true });
	const [errored, setErrored] = createSignal(false, { ownedWrite: true });

	// transferControlToOffscreen() can only run once per canvas element ever
	// — <Show keyed> tears down and remounts its children (a fresh <canvas>,
	// re-running onMount) whenever src/data identity changes, instead of
	// reusing an already-transferred canvas.
	const sourceKey = createMemo(() =>
		config.src !== undefined
			? `src:${config.src}`
			: typeof config.data === "string"
				? `data:${config.data}`
				: config.data !== undefined
					? "data:binary"
					: "empty",
	);

	const shimmerStyle = () =>
		own.outline ? buildShimmerMaskStyle(own.outline) : null;

	return (
		<div class={["tlottie-player", own.class]} {...rest}>
			<Show when={sourceKey()} keyed>
				{(_key) => {
					let canvasEl!: HTMLCanvasElement;
					let tlottie: TLottie | null = null;

					const handleLoad = (payload: TLottieEventPayload) => {
						setLoaded(true);
						setErrored(false);
						own.onLoad?.(payload);
					};
					const handleError = (payload: TLottieEventPayload) => {
						setErrored(true);
						own.onError?.(payload);
					};
					const handleComplete = (payload: TLottieEventPayload) =>
						own.onComplete?.(payload);

					// onCleanup is forbidden in ref callbacks in Solid 2; register here.
					onCleanup(() => {
						tlottie?.off("load", handleLoad);
						tlottie?.off("error", handleError);
						tlottie?.off("complete", handleComplete);
						own.lottieRefCallback?.(null);
						tlottie?.destroy();
						tlottie = null;
					});

					const attach = (el: HTMLCanvasElement) => {
						canvasEl = el;
						setLoaded(false);
						setErrored(false);
						tlottie = new TLottie({ canvas: canvasEl, ...snapshotConfig() });
						own.lottieRefCallback?.(tlottie);
						tlottie.on("load", handleLoad);
						tlottie.on("error", handleError);
						tlottie.on("complete", handleComplete);
					};

					// Playback tweaks apply live instead of tearing down and re-fetching.
					createEffect(
						() => config.speed,
						(speed) => {
							if (speed !== undefined) tlottie?.setSpeed(speed);
						},
						{ defer: true },
					);
					createEffect(
						() => config.loop,
						(loop) => {
							if (loop !== undefined) tlottie?.setLoop(loop);
						},
						{ defer: true },
					);
					createEffect(
						() => config.direction,
						(direction) => {
							if (direction !== undefined) tlottie?.setDirection(direction);
						},
						{ defer: true },
					);
					createEffect(
						() => config.fitzModifier,
						(fitzModifier) => {
							if (fitzModifier !== undefined)
								tlottie?.setFitzModifier(fitzModifier);
						},
						{ defer: true },
					);

					return (
						<canvas
							ref={attach}
							class={{ "tlottie-ready": loaded() }}
							onClick={own.playOnClick ? () => tlottie?.play() : undefined}
						/>
					);
				}}
			</Show>
			<Show when={own.outline}>
				{(_outline) => (
					<div
						class={[
							"tlottie-shimmer",
							{ "tlottie-hidden": loaded() && !errored() },
						]}
						style={{
							"mask-image": shimmerStyle()?.maskImage,
							"-webkit-mask-image": shimmerStyle()?.WebkitMaskImage,
						}}
					/>
				)}
			</Show>
		</div>
	);
}
