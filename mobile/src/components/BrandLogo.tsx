import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export function BrandLogo({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Defs>
        <LinearGradient id="pwMobileLogoGrad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <Stop offset="0%" stopColor="#34D399" />
          <Stop offset="55%" stopColor="#10B981" />
          <Stop offset="100%" stopColor="#059669" />
        </LinearGradient>
      </Defs>
      <Rect x="2" y="2" width="44" height="44" rx="12" fill="url(#pwMobileLogoGrad)" />
      <Rect
        x="2.75"
        y="2.75"
        width="42.5"
        height="42.5"
        rx="11.25"
        stroke="#FFFFFF"
        strokeOpacity={0.25}
        strokeWidth={1.5}
      />
      <Circle cx="24" cy="14.5" r="5.5" fill="#ECFDF5" />
      <Path d="M24 11.7V17.3" stroke="#059669" strokeWidth={1.8} strokeLinecap="round" />
      <Rect x="11" y="16.5" width="26" height="19.5" rx="5" fill="#0B162C" stroke="#FFFFFF" strokeWidth={1.6} />
      <Path
        d="M15.5 29.5L19.5 25.5L22.5 28L26.5 23.5"
        stroke="#34D399"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect x="27" y="23.25" width="11" height="6" rx="3" fill="#FFFFFF" />
      <Circle cx="30.2" cy="26.25" r="1.4" fill="#059669" />
    </Svg>
  );
}
