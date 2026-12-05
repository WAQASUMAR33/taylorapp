import {
    getCountries,
    getCountryCallingCode,
    parsePhoneNumberFromString
} from "libphonenumber-js";

const regionNames = new Intl.DisplayNames(["en"], {
    type: "region"
});

export const PHONE_COUNTRIES = getCountries().map(country => ({
    country,
    name: regionNames.of(country),
    code: "+" + getCountryCallingCode(country)
})).sort((a, b) => {
    if (a.country === "PK") return -1;
    if (b.country === "PK") return 1;
    return a.name.localeCompare(b.name);
});

function parseNumber(value, country) {
    try {
        return parsePhoneNumberFromString(value, {
            defaultCountry: country,
            extract: false
        });
    } catch {
        return undefined;
    }
}

function parseStoredPhone(value) {
    const raw = String(value || "").trim();

    if (!raw) return undefined;

    if (!/^[+\d\s().-]+$/.test(raw)) {
        return undefined;
    }

    const digits = raw.replace(/\D/g, "");

    if (raw.startsWith("+")) {
        return parseNumber("+" + digits);
    }

    if (digits.startsWith("00")) {
        return parseNumber("+" + digits.slice(2));
    }

    const local = parseNumber(digits, "PK");

    if (local?.isValid() && local.country === "PK") {
        return local;
    }

    if (digits.startsWith("92")) {
        const international = parseNumber("+" + digits);
        if (international?.isValid()) return international;
    }

    return undefined;
}

export function splitCustomerPhone(value) {
    const raw = String(value || "");
    const parsed = parseStoredPhone(raw);

    if (parsed?.country && parsed.isPossible()) {
        return {
            country: parsed.country,
            phone: parsed.nationalNumber
        };
    }

    return {
        country: "PK",
        phone: raw
    };
}

export function formatCustomerPhone(value, country = "PK") {
    const raw = String(value || "").trim();

    if (!raw) return "";

    const input = raw.startsWith("00")
        ? "+" + raw.slice(2)
        : raw;

    const parsed = parseNumber(input, country);

    if (!parsed?.isValid() || parsed.ext) {
        throw new Error(
            "Please enter a valid phone number for the selected country."
        );
    }

    if (parsed.countryCallingCode !== getCountryCallingCode(country)) {
        throw new Error(
            "Phone number does not match the selected country code."
        );
    }

    return parsed.number;
}

export function getWhatsAppPhone(value) {
    const parsed = parseStoredPhone(value);
    return parsed?.isValid()
        ? parsed.number.slice(1)
        : "";
}
