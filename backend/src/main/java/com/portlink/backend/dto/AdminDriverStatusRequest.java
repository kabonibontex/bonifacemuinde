package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminDriverStatusRequest {
    private String adminPassword;
    private String status;
}
