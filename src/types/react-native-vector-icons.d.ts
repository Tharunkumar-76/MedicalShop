declare module 'react-native-vector-icons/MaterialCommunityIcons' {
  import type React from 'react';
  import type {TextProps} from 'react-native';

  interface IconProps extends TextProps {
    color?: string;
    name: string;
    size?: number;
  }

  const MaterialCommunityIcons: React.ComponentType<IconProps>;
  export default MaterialCommunityIcons;
}
