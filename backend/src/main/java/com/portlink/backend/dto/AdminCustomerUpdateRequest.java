package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminCustomerUpdateRequest {
    private String adminPassword;
    private String username;
    private String fullName;
    private String email;
    private String phoneNumber;
    private Boolean active;
}

