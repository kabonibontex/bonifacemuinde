package com.portlink.backend.util;

public class Constants {
    
    // API Endpoints
    public static final String BASE_URL = "/api";
    public static final String AUTH_URL = BASE_URL + "/auth";
    public static final String ADMIN_URL = BASE_URL + "/admin";
    public static final String CUSTOMER_URL = BASE_URL + "/customer";
    public static final String DRIVER_URL = BASE_URL + "/driver";
    public static final String PUBLIC_URL = BASE_URL + "/public";
    public static final String PAYMENT_URL = BASE_URL + "/payments";
    public static final String SHIPMENT_URL = BASE_URL + "/shipments";
    public static final String TRACKING_URL = BASE_URL + "/tracking";
    
    // Roles
    public static final String ROLE_ADMIN = "ADMIN";
    public static final String ROLE_DRIVER = "DRIVER";
    public static final String ROLE_CUSTOMER = "CUSTOMER";
    
    // Shipment Status
    public enum ShipmentStatus {
        PENDING,
        ASSIGNED,
        IN_TRANSIT,
        DELIVERED,
        CANCELLED
    }
    
    // Payment Status
    public enum PaymentStatus {
        PENDING,
        COMPLETED,
        FAILED,
        REFUNDED
    }
    
    // Driver Status
    public enum DriverStatus {
        AVAILABLE,
        ON_TRIP,
        OFF_DUTY,
        SUSPENDED
    }
    
    // Truck Status
    public enum TruckStatus {
        AVAILABLE,
        ASSIGNED,
        MAINTENANCE,
        OUT_OF_SERVICE
    }
    
    // User Roles Enum for MongoDB
    public enum UserRole {
        ADMIN,
        DRIVER,
        CUSTOMER
    }
    
    // M-Pesa Constants
    public static final String MPESA_TRANSACTION_TYPE = "CustomerPayBillOnline";
    public static final String MPESA_CALLBACK_URL = "/api/payments/mpesa-callback";
    public static final String MPESA_BUSINESS_SHORTCODE = "174379";
    public static final String MPESA_PASSKEY = "your_passkey_here";
    
    // Security Constants
    public static final long JWT_EXPIRATION = 86400000; // 24 hours
    public static final String JWT_SECRET = "404E635266556A586E3272357538782F413F4428472B4B6250645367566B5970";
    public static final String TOKEN_PREFIX = "Bearer ";
    public static final String HEADER_STRING = "Authorization";
    
    // Error Messages
    public static final String ERROR_USER_NOT_FOUND = "User not found";
    public static final String ERROR_INVALID_CREDENTIALS = "Invalid username or password";
    public static final String ERROR_USERNAME_EXISTS = "Username already exists";
    public static final String ERROR_SHIPMENT_NOT_FOUND = "Shipment not found";
    public static final String ERROR_PAYMENT_FAILED = "Payment processing failed";
    public static final String ERROR_INVALID_CODE = "Invalid or expired unlock code";
    public static final String ERROR_UNAUTHORIZED = "Unauthorized access";
    
    // Success Messages
    public static final String SUCCESS_REGISTRATION = "User registered successfully";
    public static final String SUCCESS_LOGIN = "Login successful";
    public static final String SUCCESS_PAYMENT = "Payment processed successfully";
    public static final String SUCCESS_CODE_GENERATED = "Unlock code generated successfully";
    public static final String SUCCESS_CODE_VERIFIED = "Code verified successfully";
    
    // ID Prefixes
    public static final String SHIPMENT_ID_PREFIX = "SHP";
    public static final String DRIVER_ID_PREFIX = "DRV";
    public static final String TRUCK_ID_PREFIX = "TRK";
    public static final String USER_ID_PREFIX = "USR";
    public static final String PAYMENT_ID_PREFIX = "PAY";
    public static final String CODE_ID_PREFIX = "COD";
    
    // Default Values
    public static final double DEFAULT_SHIPPING_RATE_PER_KM = 100.0;
    public static final int UNLOCK_CODE_LENGTH = 6;
    public static final int UNLOCK_CODE_EXPIRY_HOURS = 24;
}
