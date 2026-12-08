import { PRODUCT_NAME } from '@gt7/shared';

export function ProductBrand() {
  return (
    <img
      className="product-brand"
      src="/bono-engineer.svg"
      width={108}
      height={42}
      alt={PRODUCT_NAME}
    />
  );
}
