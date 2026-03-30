package com.portlink.backend.service;

import com.portlink.backend.model.Driver;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.PaymentStatus;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.User;
import com.portlink.backend.service.email.EmailSender;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class DriverCheckoutEmailService {

    private final EmailSender emailSender;
    private final FailedEmailNotificationService failedEmailNotificationService;

    @Value("${contact.receiver.email:portlink.bonny@gmail.com}")
    private String receiverEmail;

    public void sendCheckoutNotifications(Driver driver, User customer, Shipment shipment, Payment payment, String comment) {
        String systemReplyTo = driver != null && driver.getEmail() != null ? driver.getEmail().trim() : "";
        String systemSubject = "RE: Shipment delivered";
        String systemBody = buildSystemEmailBody(driver, customer, shipment, payment, comment);
        try {
            sendSystemNotification(driver, customer, shipment, payment, comment);
        } catch (Exception ex) {
            System.err.println("Driver checkout system-email failed for shipment "
                    + (shipment != null ? safe(shipment.getShipmentId()) : "-")
                    + ": " + ex.getMessage());
            failedEmailNotificationService.queueFailedNotification(
                    "DRIVER_CHECKOUT_SYSTEM",
                    receiverEmail,
                    systemSubject,
                    systemBody,
                    systemReplyTo,
                    shipment != null ? shipment.getShipmentId() : "",
                    driver != null ? driver.getDriverId() : "",
                    customer != null ? customer.getUserId() : "",
                    ex.getMessage()
            );
        }

        String customerSubject = "shipment delivered succesfully";
        String customerBody = buildCustomerEmailBody(driver, customer, shipment, payment, comment);
        try {
            sendCustomerNotification(driver, customer, shipment, payment, comment);
        } catch (Exception ex) {
            System.err.println("Driver checkout customer-email failed for shipment "
                    + (shipment != null ? safe(shipment.getShipmentId()) : "-")
                    + ": " + ex.getMessage());
            failedEmailNotificationService.queueFailedNotification(
                    "DRIVER_CHECKOUT_CUSTOMER",
                    customer != null ? customer.getEmail() : "",
                    customerSubject,
                    customerBody,
                    "",
                    shipment != null ? shipment.getShipmentId() : "",
                    driver != null ? driver.getDriverId() : "",
                    customer != null ? customer.getUserId() : "",
                    ex.getMessage()
            );
        }
    }

    private void sendSystemNotification(Driver driver, User customer, Shipment shipment, Payment payment, String comment) {
        if (receiverEmail == null || receiverEmail.isBlank() || shipment == null) {
            return;
        }

        String replyTo = driver != null && driver.getEmail() != null ? driver.getEmail().trim() : "";
        emailSender.send(receiverEmail.trim(), "RE: Shipment delivered",
                buildSystemEmailBody(driver, customer, shipment, payment, comment), replyTo);
    }

    private void sendCustomerNotification(Driver driver, User customer, Shipment shipment, Payment payment, String comment) {
        if (customer == null || customer.getEmail() == null || customer.getEmail().isBlank() || shipment == null) {
            return;
        }

        emailSender.send(customer.getEmail().trim(), "shipment delivered succesfully",
                buildCustomerEmailBody(driver, customer, shipment, payment, comment), "");
    }

    private String buildSystemEmailBody(Driver driver, User customer, Shipment shipment, Payment payment, String comment) {
        String paymentStatus = resolvePaymentStatus(payment, shipment);
        return "Driver Name: " + safe(driver != null ? driver.getName() : null) + "\n"
                + "Driver Phone Number: " + safe(driver != null ? driver.getPhoneNumber() : null) + "\n"
                + "Customer Name: " + safe(customer != null ? customer.getFullName() : null) + "\n"
                + "Customer Phone Number: " + safe(customer != null ? customer.getPhoneNumber() : null) + "\n"
                + "Shipment ID: " + safe(shipment != null ? shipment.getShipmentId() : null) + "\n"
                + "Payment Status: " + paymentStatus + "\n"
                + "Driver Comment: " + safe(comment) + "\n";
    }

    private String buildCustomerEmailBody(Driver driver, User customer, Shipment shipment, Payment payment, String comment) {
        String paymentStatus = resolvePaymentStatus(payment, shipment);
        double amountPaid = resolveAmountPaid(payment, shipment);
        String adminName = safe(shipment != null ? shipment.getAssignedByAdminName() : null);
        if ("-".equals(adminName)) {
            adminName = "PortLink Admin";
        }
        return "Customer Name: " + safe(customer != null ? customer.getFullName() : null) + "\n"
                + "Customer Phone Number: " + safe(customer != null ? customer.getPhoneNumber() : null) + "\n"
                + "Shipment ID: " + safe(shipment != null ? shipment.getShipmentId() : null) + "\n"
                + "Driver Name: " + safe(driver != null ? driver.getName() : null) + "\n"
                + "Driver Phone Number: " + safe(driver != null ? driver.getPhoneNumber() : null) + "\n"
                + "Shipment Payment Status: " + paymentStatus + "\n"
                + "Amount Paid: KES " + String.format("%.2f", amountPaid) + "\n\n"
                + "Driver Comment: " + safe(comment) + "\n\n"
                + "thanks for shiping with us, regards " + adminName;
    }

    private String resolvePaymentStatus(Payment payment, Shipment shipment) {
        if (payment != null && payment.getStatus() != null) {
            if (payment.getStatus() == PaymentStatus.COMPLETED) return "PAID";
            if (payment.getStatus() == PaymentStatus.FAILED) return "FAILED";
            return "PENDING";
        }
        return shipment != null && shipment.isPaymentConfirmed() ? "PAID" : "PENDING";
    }

    private double resolveAmountPaid(Payment payment, Shipment shipment) {
        if (payment != null && payment.getAmount() > 0) {
            return payment.getAmount();
        }
        return shipment != null ? shipment.getCost() : 0.0;
    }

    private String safe(String value) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.trim();
    }
}
