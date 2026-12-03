import React from 'react';
import { Text as NativeText } from 'react-native';

import { useSecureVoteI18n } from './SecureVoteI18n';
import { translateScreenText } from './SecureVoteScreenCopy';

function localizeChild(child, language) {
  if (typeof child === 'string') {
    return translateScreenText(child, language);
  }

  if (Array.isArray(child)) {
    return child.map((item, index) => (
      <React.Fragment key={index}>
        {localizeChild(item, language)}
      </React.Fragment>
    ));
  }

  return child;
}

export default function SecureVoteLocalizedText({
  children,
  style,
  ...props
}) {
  const { language, languageInfo } = useSecureVoteI18n();

  return (
    <NativeText
      {...props}
      style={[
        style,
        {
          writingDirection: languageInfo.direction,
        },
      ]}
    >
      {localizeChild(children, language)}
    </NativeText>
  );
}
