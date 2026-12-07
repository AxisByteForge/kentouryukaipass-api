export const onlyDigits = (value: string): string => value.replace(/\D/g, '');

/**
 * CPF com dígitos verificadores corretos (aceita com ou sem máscara).
 * Recusa sequências repetidas (000.000.000-00, 111..., etc.), que passam no
 * cálculo mas não existem.
 */
export const isValidCpf = (value: string): boolean => {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const checkDigit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += Number(digits[i]) * (length + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };

  return (
    checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10])
  );
};
