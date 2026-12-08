import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

export type Button3DVariant = 'primary' | 'secondary' | 'danger';
export type Button3DSize = 'sm' | 'md' | 'lg';

export interface Button3DProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: Ref<HTMLButtonElement>;
  variant?: Button3DVariant;
  size?: Button3DSize;
  block?: boolean;
  icon?: boolean;
  /** Highlights a toggle/segment that is currently on. */
  active?: boolean;
  /** Second, smaller line under the label (e.g. the combo name on "Banting"). */
  sub?: ReactNode;
}

/**
 * Pressable 3D button: a raised face over a darker edge that sinks when pressed.
 * Colours come from the active theme tokens (see styles/global.css `.btn3d`).
 */
export function Button3D({
  variant = 'secondary',
  size = 'md',
  block = false,
  icon = false,
  active = false,
  sub,
  className = '',
  children,
  type = 'button',
  ...rest
}: Button3DProps) {
  const classes = [
    'btn3d',
    `btn3d--${variant}`,
    `btn3d--${size}`,
    block ? 'btn3d--block' : '',
    icon ? 'btn3d--icon' : '',
    active ? 'btn3d--active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} {...rest}>
      <span className="btn3d__shadow" aria-hidden="true" />
      <span className="btn3d__edge" aria-hidden="true" />
      <span className="btn3d__front">
        <span>{children}</span>
        {sub != null && <span className="btn3d__sub">{sub}</span>}
      </span>
    </button>
  );
}
