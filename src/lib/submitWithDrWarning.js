export async function submitWithDrWarning(url, options) {
    const response = await fetch(url, options);

    if (response.status !== 409) {
        return response;
    }

    const data = await response.clone().json().catch(() => null);

    if (data?.code === "BOOKING_CREDIT_WARNING") {
        const w = data.warning;
        const money = n => Number(n).toLocaleString("en-PK");

        const message = [
            "اہم اطلاع: بکنگ میں اضافی ادائیگی",
            "",
            `Booking: ${w.bookingNumber}`,
            `گاہک: ${w.customerName}`,
            `بلنگ اکاؤنٹ: ${w.billingName}`,
            `نیا بل: Rs. ${money(w.revisedTotal)}`,
            `ادا شدہ رقم: Rs. ${money(w.paid)}`,
            `کل اضافی رقم: Rs. ${money(w.excess)}`,
            `اضافی کریڈٹ: Rs. ${money(w.additionalCredit)}`,
            "",
            "براہ کرم رقم دوبارہ چیک کریں۔",
            "کیا آپ بکنگ میں تبدیلی کی تصدیق کرتے ہیں؟"
        ].join("\\n");

        if (!window.confirm(message)) {
            throw new Error("تبدیلی منسوخ کر دی گئی۔ کوئی رقم تبدیل نہیں ہوئی۔");
        }

        return submitWithDrWarning(url, {
            ...options,
            body: JSON.stringify({
                ...JSON.parse(options.body),
                bookingCreditConfirmation: w.confirmationKey
            })
        });
    }

    if (data?.code !== "DR_BALANCE_WARNING") {
        return response;
    }

    const w = data.warning;

    const money = value => Number(value).toLocaleString("en-PK", {
        maximumFractionDigits: 2
    });

    const message = [
        "اہم اطلاع",
        "",
        "اس لین دین کے بعد گاہک کے اکاؤنٹ میں اضافی رقم جمع ہو جائے گی۔",
        "",
        `گاہک: ${w.customerName}`,
        `کل بقایا: Rs. ${money(w.totalOutstanding)}`,
        `وصول کی جانے والی رقم: Rs. ${money(w.payment)}`,
        `رعایت: Rs. ${money(w.discount)}`,
        `ادائیگی کے بعد اضافی رقم: Rs. ${money(w.resultingDr)} Dr`,
        "",
        "براہِ کرم رقم دوبارہ چیک کریں۔",
        "کیا آپ اس لین دین کی تصدیق کرنا چاہتے ہیں؟"
    ].join("\n");

    if (!window.confirm(message)) {
        throw new Error("Transaction cancelled. No payment recorded.");
    }

    const body = JSON.parse(options.body);

    return fetch(url, {
        ...options,
        body: JSON.stringify({
            ...body,
            drWarningAcknowledged: true,
            drWarningBalance: w.currentBalance,
            drWarningResult: w.resultingBalance
        })
    });
}
