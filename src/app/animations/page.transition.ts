import { createAnimation, type Animation } from '@ionic/angular';

interface NavTransitionOpts {
  enteringEl: HTMLElement;
  leavingEl?: HTMLElement;
  direction?: 'forward' | 'back';
}

export const owPageTransition = (
  _baseEl: HTMLElement,
  opts: NavTransitionOpts
): Animation => {
  const duration = 280;
  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const isBack = opts.direction === 'back';

  const rootAnimation = createAnimation()
    .duration(duration)
    .easing(easing);

  const enterAnimation = createAnimation()
    .addElement(opts.enteringEl)
    .beforeRemoveClass('ion-page-invisible')
    .fromTo('opacity', '0.01', '1')
    .fromTo(
      'transform',
      isBack ? 'translateX(-18px) scale(0.992)' : 'translateX(22px) scale(0.992)',
      'translateX(0px) scale(1)'
    )
    .afterClearStyles(['transform', 'opacity']);

  rootAnimation.addAnimation(enterAnimation);

  if (opts.leavingEl) {
    const leaveAnimation = createAnimation()
      .addElement(opts.leavingEl)
      .fromTo('opacity', '1', '0')
      .fromTo(
        'transform',
        'translateX(0px) scale(1)',
        isBack ? 'translateX(18px) scale(0.992)' : 'translateX(-16px) scale(0.992)'
      )
      .afterClearStyles(['transform', 'opacity']);

    rootAnimation.addAnimation(leaveAnimation);
  }

  return rootAnimation;
};
