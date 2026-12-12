const vendorForm = document.getElementById('vendorForm');
const serviceType = document.getElementById('serviceType');
const serviceSubmit = document.getElementById('serviceSubmit');
const selectedPlan = document.getElementById('selectedPlan');
const businessType = document.getElementById('get-started-field-5');
const otherBusinessType = document.getElementById('otherBusinessType');
const updateBusinessType = () => {
    const active = !businessType.disabled && businessType.value === 'Other';
    document.getElementById('otherBusinessTypeFields').hidden = !active;
    otherBusinessType.disabled = !active;
    otherBusinessType.required = active;
    otherBusinessType.setCustomValidity('');
};
businessType.addEventListener('change', updateBusinessType);
const serviceFields = {
    subscription: document.getElementById('subscriptionFields'),
    bulk: document.getElementById('bulkFields'),
    charter: document.getElementById('charterFields')
};
const params = new URLSearchParams(window.location.search);
const requestedService = params.get('service');
const registrationPlans = {
    Basic: { price: 67500, units: 45 },
    Growth: { price: 105000, units: 75 },
    Business: { price: 143000, units: 110 }
};
const planParam = Object.keys(registrationPlans).find(plan => plan.toLowerCase() === (params.get('plan') || '').trim().toLowerCase()) || '';
if (Object.hasOwn(serviceFields, requestedService)) {
    serviceType.value = requestedService;
} else if (planParam) {
    serviceType.value = 'subscription';
}
selectedPlan.value = serviceType.value === 'subscription' ? planParam || '' : '';
const updateSelectedPlan = () => {
    const plan = Object.hasOwn(registrationPlans, selectedPlan.value) ? registrationPlans[selectedPlan.value] : null;
    document.getElementById('registrationPlanSummary').textContent = plan
        ? `${selectedPlan.value} plan: ₦${plan.price.toLocaleString('en-NG')} / month · ${plan.units} delivery units. Routes use 1–7 units per delivery.`
        : 'Choose a plan to see your monthly price and delivery units.';
};
selectedPlan.addEventListener('change', updateSelectedPlan);

const bulkDate = document.getElementById('bulkDate');
const charterDate = document.getElementById('charterDate');
const charterReturnDate = document.getElementById('charterReturnDate');
const charterTripType = document.getElementById('charterTripType');
const charterTime = document.getElementById('charterTime');
const charterReturnTime = document.getElementById('charterReturnTime');
const updateMinimumDate = () => {
    const today = new Date();
    const minimum = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    bulkDate.min = minimum;
    charterDate.min = minimum;
    charterReturnDate.min = charterDate.value && charterDate.value > minimum ? charterDate.value : minimum;
};

const toggleFields = (container, active) => {
    container.hidden = !active;
    container.querySelectorAll('input, select, textarea').forEach(input => {
        input.disabled = !active;
        input.required = active && input.type !== 'hidden' && !input.hasAttribute('data-optional');
        input.setCustomValidity('');
    });
};

const validateCharterReturn = () => {
    charterReturnDate.setCustomValidity('');
    charterReturnTime.setCustomValidity('');
    if (serviceType.value !== 'charter' || charterTripType.value !== 'return') return;
    if (charterDate.value && charterReturnDate.value && charterReturnDate.value < charterDate.value) {
        charterReturnDate.setCustomValidity('Return date must be on or after the travel date.');
    } else if (charterDate.value && charterReturnDate.value === charterDate.value && charterTime.value && charterReturnTime.value && charterReturnTime.value <= charterTime.value) {
        charterReturnTime.setCustomValidity('Return departure time must be after the outward departure time.');
    }
};
const updateCharterReturnFields = () => {
    toggleFields(document.getElementById('charterReturnFields'), serviceType.value === 'charter' && charterTripType.value === 'return');
    updateMinimumDate();
    validateCharterReturn();
};

const quoteCopy = {
    bulk: {
        eyebrow:'Bulk haulage', heading:'Tell us what needs to move.',
        description:'Share your load, route and preferred date to request a haulage quote. No account is required.',
        formHeading:'Request a bulk haulage quote',
        note:'This opens WhatsApp with your details. Send the message there to request a quote. Your move is confirmed only after our team agrees the price and availability with you.'
    },
    charter: {
        eyebrow:'Bus & luxury bus charter', heading:'Plan your group journey.',
        description:'Tell us your passenger count, route and travel dates to request a bus or luxury bus charter quote. No account is required.',
        formHeading:'Request a charter quote',
        note:'This opens WhatsApp with your trip details. Send the message there to request a quote. Your trip is confirmed only after our team agrees the quote, bus availability and itinerary with you.'
    }
};
const updateServiceFields = () => {
    const isBulk = serviceType.value === 'bulk';
    const isCharter = serviceType.value === 'charter';
    const isQuote = isBulk || isCharter;
    const copy = quoteCopy[serviceType.value];
    Object.entries(serviceFields).forEach(([service, fields]) => toggleFields(fields, service === serviceType.value));
    toggleFields(document.getElementById('accountFields'), !isQuote);
    toggleFields(document.getElementById('registrationPlanFields'), serviceType.value === 'subscription');
    updateCharterReturnFields();
    updateBusinessType();
    document.getElementById('get-started-field-2').required = !isCharter;
    document.getElementById('get-started-field-2').setCustomValidity('');
    document.getElementById('serviceBusinessLabel').textContent = isCharter ? 'Company / group name (optional)' : 'Business name';
    // A plan chosen on the pricing page must never be applied to another service.
    if (serviceType.value !== 'subscription') selectedPlan.value = '';
    updateSelectedPlan();
    document.getElementById('subscriptionRules').hidden = isQuote;
    document.getElementById('bulkGuidance').hidden = !isBulk;
    document.getElementById('charterGuidance').hidden = !isCharter;
    document.getElementById('serviceEyebrow').textContent = copy ? copy.eyebrow : 'Become a vendor';
    document.getElementById('serviceHeading').textContent = copy ? copy.heading : 'Become a vendor';
    document.getElementById('serviceDescription').textContent = copy ? copy.description
        : "Join Apexwings' growing network of Lagos businesses and get access to structured, subscription-based delivery support.";
    document.getElementById('serviceFormHeading').textContent = copy ? copy.formHeading : 'Create your vendor account';
    document.getElementById('serviceFormDescription').textContent = isQuote
        ? 'Complete the details below, then send the prepared message to our team on WhatsApp.'
        : 'Choose your service and create your vendor account. You can sign in after registration.';
    document.getElementById('serviceNote').textContent = copy ? copy.note
        : 'Monthly subscriptions are paid upfront for the selected plan.';
    serviceSubmit.textContent = isQuote ? 'Continue on WhatsApp ↗' : 'Create vendor account ↗';
    updateMinimumDate();
};

serviceType.addEventListener('change', updateServiceFields);
bulkDate.addEventListener('focus', updateMinimumDate);
charterDate.addEventListener('focus', updateMinimumDate);
charterReturnDate.addEventListener('focus', updateMinimumDate);
charterTripType.addEventListener('change', updateCharterReturnFields);
for (const input of [charterDate, charterTime, charterReturnDate, charterReturnTime]) {
    input.addEventListener('change', () => {updateMinimumDate(); validateCharterReturn();});
}
vendorForm.addEventListener('input', event => {
    if (typeof event.target.setCustomValidity === 'function') event.target.setCustomValidity('');
});

vendorForm.addEventListener('submit', event => {
    event.preventDefault();
    updateMinimumDate();
    vendorForm.querySelectorAll('input:required:not(:disabled), textarea:required:not(:disabled)').forEach(input => {
        input.setCustomValidity(input.value.trim() ? '' : 'Please enter this detail.');
    });
    validateCharterReturn();
    if (!vendorForm.reportValidity()) return;
    const value = id => formValue(vendorForm, `#${id}`);
    const name = value('get-started-field-1');
    const businessName = value('get-started-field-2');
    const phone = value('get-started-field-3');
    const email = value('get-started-field-4');
    if (serviceType.value === 'charter') {
        const vehicleLabel = {bus:'Bus', luxury_bus:'Luxury bus', recommend:'Please recommend a suitable bus'}[value('charterVehicle')];
        const isReturn = value('charterTripType') === 'return';
        const message = [
            'Hello ApexWings, I would like a bus charter quote.',
            `Name: ${name}`, `Company / group: ${businessName || 'Not provided'}`, `Phone: ${phone}`, `Email: ${email}`,
            `Passengers: ${value('charterPassengers')}`, `Preferred vehicle: ${vehicleLabel}`,
            `Trip type: ${isReturn ? 'Return trip' : 'One-way'}`,
            `Pickup: ${value('charterPickup')}`, `Destination: ${value('charterDestination')}`,
            `Travel date: ${value('charterDate')}`, `Departure time (Nigeria): ${value('charterTime')}`,
            ...(isReturn ? [`Return date: ${value('charterReturnDate')}`, `Return departure time (Nigeria): ${value('charterReturnTime')}`] : []),
            `Luggage and special requests: ${value('charterNotes') || 'None provided'}`,
            'Please confirm the quote, passenger capacity, bus availability and trip arrangements.'
        ].join('\n');
        window.location.href = `https://wa.me/2347015414492?text=${encodeURIComponent(message)}`;
        return;
    }
    if (serviceType.value === 'bulk') {
        const message = [
            'Hello Apexwings, I would like a bulk haulage quote.',
            `Name: ${name}`, `Business: ${businessName}`, `Phone: ${phone}`, `Email: ${email}`,
            `Goods: ${value('bulkDetails')}`, `Quantity and packaging: ${value('bulkQuantity')}`,
            `Estimated weight or dimensions: ${value('bulkSize')}`,
            `Pickup: ${value('bulkPickup')}`, `Destination: ${value('bulkDropoff')}`,
            `Preferred pickup date: ${value('bulkDate')}`,
            `Handling and access notes: ${value('bulkHandling') || 'None provided'}`,
            'Please confirm the quote, vehicle availability and pickup timing.'
        ].join('\n');
        window.location.href = `https://wa.me/2347015414492?text=${encodeURIComponent(message)}`;
        return;
    }
    submitRequest(vendorForm, '/api/vendor', {
        name, businessName, phone, email,
        businessAddress: value('businessAddress'),
        password: value('vendorPassword'),
        plan: serviceType.value === 'subscription' ? selectedPlan.value : '',
        service: serviceType.value,
        businessType: value('get-started-field-5'),
        otherBusinessType: businessType.value === 'Other' ? value('otherBusinessType') : '',
        monthlyVolume: serviceType.value === 'subscription' ? value('monthlyVolume') : ''
    }, 'Account created. You can now sign in.', () => {
        window.location.href = `portal.html?email=${encodeURIComponent(email)}`;
    });
});

updateServiceFields();
