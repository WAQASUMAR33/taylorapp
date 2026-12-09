export function phoneSearchTerms(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return [];

    const terms = new Set([raw]);

    if (!/^[+\d\s().-]+$/.test(raw)) {
        return [...terms];
    }

    const digits = raw.replace(/\D/g, "");

    if (digits.length < 4) return [...terms];

    terms.add(digits);

    let national = "";

    if (digits.startsWith("0092")) {
        national = digits.slice(4);
    } else if (digits.startsWith("92")) {
        national = digits.slice(2);
    } else if (!raw.startsWith("+") && digits.startsWith("03")) {
        national = digits.slice(1);
    } else if (!raw.startsWith("+") && digits.startsWith("3")) {
        national = digits;
    }

    if (/^3\d{2,9}$/.test(national)) {
        terms.add(national);
        terms.add("0" + national);
        terms.add("92" + national);
        terms.add("+92" + national);
        terms.add("0092" + national);
    }

    if (digits.startsWith("00") && digits.length >= 6) {
        terms.add(digits.slice(2));
    }

    return [...terms];
}

export function phoneSearchConditions(value) {
    return phoneSearchTerms(value).map(term => ({
        phone: { contains: term }
    }));
}

export function matchesCustomerPhone(phone, query) {
    const raw = String(phone ?? "").toLowerCase();
    const digits = raw.replace(/\D/g, "");
    const terms = phoneSearchTerms(query);

    if (!terms.length) return true;

    return terms.some(term =>
        raw.includes(term.toLowerCase()) ||
        (/^\d{4,}$/.test(term) && digits.includes(term))
    );
}
